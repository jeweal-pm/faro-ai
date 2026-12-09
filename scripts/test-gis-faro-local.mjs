#!/usr/bin/env node

// Local, read-only smoke test for GIS FARO prompts. Uses the system Chrome and
// Node's built-in WebSocket/CDP client; it does not install browser packages.
// Credentials are entered at runtime and are never printed or written to disk.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const LOGIN_URL = process.env.GIS_LOGIN_URL || 'http://localhost:5003/login';
const FARO_URL = process.env.GIS_FARO_URL || 'http://localhost:5003/app/faro-test?farotest=true';
const PROMPTS = (process.env.FARO_TEST_PROMPTS || 'ham po|ham pending po|ham approved po|born po|po out stand|po')
  .split('|').map((value) => value.trim()).filter(Boolean);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function askHidden(label) {
  stdout.write(label);
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    const rl = readline.createInterface({ input: stdin, output: stdout });
    const value = await rl.question('');
    rl.close();
    return value;
  }
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = (chunk) => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\r' || char === '\n') {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          reject(new Error('Cancelled'));
          return;
        }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function ask(label, defaultValue) {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  const answer = await rl.question(`${label}${defaultValue ? ` [${defaultValue}]` : ''}: `);
  rl.close();
  return answer.trim() || defaultValue || '';
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      } else if (message.method) {
        for (const listener of this.listeners.get(message.method) || []) listener(message.params);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 30000).unref?.();
    });
  }
  on(method, listener) {
    const items = this.listeners.get(method) || [];
    items.push(listener);
    this.listeners.set(method, items);
  }
  close() { this.ws.close(); }
}

async function evaluate(cdp, expression, awaitPromise = true) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Browser script failed');
  return result.result?.value;
}

async function waitFor(cdp, expression, label, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await evaluate(cdp, expression).catch(() => null);
    if (value) return value;
    await sleep(300);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function main() {
  const store = await ask('GIS store name', 'demo3');
  const email = await ask('GIS email', 's@s.com');
  const password = await askHidden('GIS password (input hidden): ');
  if (!store || !email || !password) throw new Error('Store, email, and password are required.');

  const profileDir = await mkdtemp(join(tmpdir(), 'gis-faro-local-'));
  const chromePath = process.env.CHROME_BIN || '/usr/bin/google-chrome';
  const chrome = spawn(chromePath, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore'] });
  let cdp;
  try {
    const activePortFile = join(profileDir, 'DevToolsActivePort');
    let wsUrl = '';
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        const [port, path] = (await readFile(activePortFile, 'utf8')).trim().split('\n');
        const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
        const target = targets.find((item) => item.type === 'page');
        if (target?.webSocketDebuggerUrl) {
          wsUrl = target.webSocketDebuggerUrl;
          break;
        }
        if (path) wsUrl = `ws://127.0.0.1:${port}${path}`;
      } catch { /* Chrome is still starting. */ }
      await sleep(150);
    }
    if (!wsUrl) throw new Error('Could not start the temporary headless Chrome session.');
    cdp = new Cdp(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    const requests = [];
    const requestIds = new Map();
    cdp.on('Network.requestWillBeSent', (event) => {
      const url = String(event.request?.url || '');
      if (/faroai-chat|faroai-customer-birthday|store-login/i.test(url)) {
        const path = (() => { try { return new URL(url).pathname; } catch { return ''; } })();
        const origin = (() => { try { return new URL(url).origin; } catch { return ''; } })();
        const entry = { origin, path, status: 'pending', summary: null };
        requestIds.set(event.requestId, entry);
        requests.push(entry);
      }
    });
    cdp.on('Network.responseReceived', (event) => {
      const entry = requestIds.get(event.requestId);
      if (entry) entry.status = event.response.status;
    });
    cdp.on('Network.loadingFinished', async (event) => {
      const entry = requestIds.get(event.requestId);
      if (!entry) return;
      try {
        const response = await cdp.send('Network.getResponseBody', { requestId: event.requestId });
        const raw = response.base64Encoded ? Buffer.from(response.body, 'base64').toString('utf8') : response.body;
        const body = JSON.parse(raw);
        const data = body?.data && typeof body.data === 'object' ? body.data : body;
        const answer = String(data?.answer || body?.answer || '').toLowerCase();
        entry.summary = {
          topKeys: Object.keys(body || {}).slice(0, 10),
          dataKeys: Object.keys(data || {}).slice(0, 12),
          productCount: Array.isArray(data?.products) ? data.products.length : null,
          purchaseOrderCount: Array.isArray(data?.purchase_orders) ? data.purchase_orders.length : null,
          purchaseOrderTotal: Number.isInteger(data?.purchase_orders?.total) ? data.purchase_orders.total : null,
          purchaseOrderRows: Array.isArray(data?.purchase_orders?.rows) ? data.purchase_orders.rows.length : null,
          outstandingPoCount: Array.isArray(data?.outstanding_purchase_orders) ? data.outstanding_purchase_orders.length : null,
          intent: typeof data?.intent === 'string' ? data.intent : null,
          decisionUsed: typeof data?.decision_used === 'boolean' ? data.decision_used : null,
          baseSkill: typeof data?.base_skill === 'string' ? data.base_skill : null,
          searchKeys: data?.search && typeof data.search === 'object' ? Object.keys(data.search).slice(0, 8) : [],
          correlationId: body?.correlation_id || data?.correlation_id || null,
          answerKind: /no gis supplier matched/.test(answer) ? 'supplier-not-found'
            : /no purchase orders? (?:were )?found/.test(answer) ? 'no-purchase-orders'
              : /found \d+ purchase order/.test(answer) ? 'purchase-orders-found'
                : /could not|unavailable|failed/.test(answer) ? 'service-error'
                  : answer ? 'answer-present' : 'no-answer',
          errorCode: body?.error || body?.code || null,
        };
      } catch { /* Non-JSON, preflight, or unavailable response bodies are omitted. */ }
    });

    await cdp.send('Page.navigate', { url: LOGIN_URL });
    try {
      await waitFor(cdp, `!!(document.querySelector('#StoreName, input[placeholder="Store Name"]') && document.querySelector('#StoreEmail, input[type="email"], input[autocomplete="username"]') && document.querySelector('#StorePassword, input[placeholder="Password"], input[autocomplete="current-password"]'))`, 'GIS login fields');
    } catch {
      const page = await evaluate(cdp, `({url: location.href, title: document.title, text: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 700), fields: [...document.querySelectorAll('input')].map((el) => ({id: el.id, type: el.type, placeholder: el.placeholder, autocomplete: el.autocomplete, name: el.name}))})`).catch(() => null);
      console.log(`Login page did not render the expected form. URL: ${page?.url || LOGIN_URL}; title: ${page?.title || '(none)'}; visible text: ${page?.text || '(empty)'}; fields: ${JSON.stringify(page?.fields || [])}`);
      return;
    }
    await evaluate(cdp, `(() => {
      const store = document.querySelector('#StoreName, input[placeholder="Store Name"]');
      const email = document.querySelector('#StoreEmail, input[type="email"]');
      const password = document.querySelector('#StorePassword, input[placeholder="Password"], input[autocomplete="current-password"]');
      const set = (el, value) => {
        el.focus();
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
        setter.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      set(store, ${JSON.stringify(store)});
      set(email, ${JSON.stringify(email)});
      set(password, ${JSON.stringify(password)});
      return true;
    })()`);
    await evaluate(cdp, `document.querySelector('.login-page-right-col-form-login-btn span')?.click()`);

    // Wait for the normal store-login/authentication redirect; never inspect or print tokens.
    await waitFor(cdp, `!!localStorage.getItem('UserToken')`, 'GIS session token', 30000).catch(() => null);
    await sleep(500);
    const loginState = await evaluate(cdp, `({url: location.href, text: (document.body?.innerText || '').slice(0, 1200), authenticated: !!localStorage.getItem('UserToken')})`);
    if (!loginState?.authenticated) {
      console.log(`Login did not establish a GIS session. Visible page: ${String(loginState?.text || '').replace(/\s+/g, ' ').trim().slice(0, 500)}`);
      console.log(`Login request: ${requests.filter((item) => /store-login/i.test(item.path)).map((item) => item.status).join(', ') || 'not observed'}`);
      console.log('No credentials or token were printed.');
      return;
    }
    console.log('GIS login: session established.');

    await cdp.send('Page.navigate', { url: FARO_URL });
    await waitFor(cdp, `!!document.querySelector('#faro-test-query')`, 'FARO prompt input');
    const consentState = await evaluate(cdp, `({ consent: sessionStorage.getItem('faroai-chat-processing-consent'), text: document.body.innerText })`);
    if (consentState.consent !== 'accepted') {
      const consentClicked = await evaluate(cdp, `(() => {
        const label = [...document.querySelectorAll('label')].find((el) => /agree to let FaroAI process my prompt/i.test(el.innerText));
        const checkbox = label?.querySelector('input[type=checkbox]');
        if (!checkbox) return false;
        checkbox.click();
        return true;
      })()`);
      if (!consentClicked) {
        console.log('FARO page loaded, but the chat processing consent checkbox was not found. No prompts were sent.');
        return;
      }
      await sleep(200);
    }

    for (const prompt of PROMPTS) {
      const startIndex = requests.length;
      await evaluate(cdp, `(() => {
        const input = document.querySelector('#faro-test-query');
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
        setter.call(input, ${JSON.stringify(prompt)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.closest('form')?.requestSubmit();
        return true;
      })()`);
      const requestDeadline = Date.now() + 5000;
      while (requests.length <= startIndex && Date.now() < requestDeadline) await sleep(100);
      const responseDeadline = Date.now() + 75000;
      while (Date.now() < responseDeadline) {
        const pending = requests.slice(startIndex).some((item) => item.status === 'pending');
        const loading = await evaluate(cdp, `!!document.querySelector('.faro-test-ui__loading')`).catch(() => true);
        if (!pending && !loading && requests.length > startIndex) break;
        await sleep(250);
      }
      await sleep(500);
      const result = await evaluate(cdp, `(() => {
        const main = document.querySelector('main.faro-test-ui') || document.body;
        const tables = [...main.querySelectorAll('table')].map((table) => ({ rows: table.querySelectorAll('tbody tr').length, headers: [...table.querySelectorAll('thead th')].map((cell) => cell.innerText.trim()).slice(0, 8) }));
        const cards = main.querySelectorAll('.faro-test-ui__po-card, .faro-test-ui__purchase-order, .faro-test-ui__product-card').length;
        const emptyState = !!main.querySelector('.faro-test-ui__empty, .faro-test-ui__empty-state');
        const hasAlert = [...main.querySelectorAll('[role=alert], .faro-test-ui__error')].some((el) => el.innerText.trim());
        const headings = [...main.querySelectorAll('h1, h2, h3')].map((el) => el.innerText.trim()).filter(Boolean).slice(-5);
        return { tables, cards, emptyState, hasAlert, headings };
      })()`);
      const promptRequests = requests.slice(startIndex).map((item) => `${item.origin}${item.path}=${item.status}${item.summary ? ` ${JSON.stringify(item.summary)}` : ''}`).join('\n  ') || 'no FARO request observed';
      console.log(`\nPrompt: ${prompt}\nRequests:\n  ${promptRequests}\nVisible headings: ${result.headings.join(' | ') || '(none)'}\nTable rows: ${result.tables.map((table) => table.rows).join(', ') || 'none'}; cards: ${result.cards}; empty state: ${result.emptyState}; alert shown: ${result.hasAlert}${result.tables.length ? `\nTable headers: ${JSON.stringify(result.tables.map((table) => table.headers))}` : ''}`);
    }
  } finally {
    cdp?.close();
    chrome.kill('SIGTERM');
    await sleep(200);
    await rm(profileDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Local GIS FARO test stopped: ${error.message}`);
  process.exitCode = 1;
});
