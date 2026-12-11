#!/usr/bin/env node

// Runs every prompt row in the POS menu catalog through the existing local GIS
// Faro UI harness. Only bounded counts and error categories are written to the
// HTML report; returned customer or transaction details are never saved.
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CATALOG = resolve(process.env.FARO_POS_PROMPT_CATALOG || 'example-prompt/pos-menu-prompts-500.md');
const REPORT = resolve(process.env.FARO_POS_PROMPT_REPORT || 'user-check/2026-12-10-pos-menu-prompts-500-live-test-report.html');
const HARNESS = resolve('scripts/test-gis-faro-local.mjs');
const QUIET = process.env.FARO_POS_PROMPT_TEST_QUIET === '1';
const RESUME = process.env.FARO_POS_PROMPT_RESUME === '1';

const VALUE = {
  number: 'PO-21', date: '2026-11-04', name: 'Hamilton Jewelry MFG', query: 'diamond',
  id: '000000000000000000000000', status: 'pending', customer: 'Demo Customer',
  location: 'Central World', period: 'this month', sku: 'CLEO-B1', supplier: 'Hamilton Jewelry MFG',
  size: '7', range: 'this month', year: '2026', metal: '18k gold', stone: 'diamond',
  collection: 'Cleo', style: 'classic', 'jewelry type': 'ring', shape: 'round', color: 'white',
  setting: 'solitaire', clarity: 'VS1', tag: 'diamond', theme: 'classic', occasion: 'anniversary',
  description: 'diamond ring', 'stone group': 'diamond', item: 'ring', cut: 'round', purity: '18k',
  prompt: 'diamond ring', type: 'ring', grade: 'excellent', material: 'gold', staff: 'Demo Staff',
  service: 'repair', code: 'TEST-001', product: 'diamond ring', category: 'ring',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function parseCatalog(markdown) {
  const section = markdown.split('## Prompt catalog', 2)[1];
  if (!section) throw new Error('Prompt catalog section was not found.');
  let module = '';
  const rows = [];
  for (const line of section.split(/\r?\n/)) {
    const heading = line.match(/^###\s+\d+\.\s+(.+?)\s+·\s+\d+ prompts/);
    if (heading) module = heading[1];
    const match = line.match(/^\|\s*(\d{1,2})?\s*\|\s*`([^`]+)`/);
    if (!match) continue;
    const original = match[2].trim();
    const prompt = original.replace(/\{([^}]+)\}/g, (_, key) => VALUE[key.toLowerCase()] ?? `test-${key.toLowerCase().replace(/\s+/g, '-')}`);
    rows.push({ module, sourceNumber: match[1] || '', original, prompt, status: 'Not run', count: null, evidence: 'Waiting for the live UI check.' });
  }
  return rows;
}

function tableHtml(rows) {
  const body = rows.map((row, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(row.module)}</td><td><code>${escapeHtml(row.original)}</code>${row.prompt !== row.original ? `<small>Submitted: <code>${escapeHtml(row.prompt)}</code></small>` : ''}</td><td>${escapeHtml(row.status)}</td><td>${row.count ?? '—'}</td><td>${escapeHtml(row.evidence)}</td></tr>`).join('');
  const counts = rows.reduce((acc, row) => { acc[row.status] = (acc[row.status] || 0) + 1; return acc; }, {});
  const summary = Object.entries(counts).map(([status, count]) => `<span><b>${count}</b> ${escapeHtml(status)}</span>`).join('');
  const modules = new Map();
  for (const row of rows) {
    const countsForModule = modules.get(row.module) || { total: 0, found: 0, empty: 0, other: 0 };
    countsForModule.total += 1;
    if (row.status === 'Found records') countsForModule.found += 1;
    else if (row.status === 'No matching records') countsForModule.empty += 1;
    else countsForModule.other += 1;
    modules.set(row.module, countsForModule);
  }
  const moduleSummary = [...modules.entries()].map(([module, item]) => `<tr><td>${escapeHtml(module)}</td><td>${item.total}</td><td>${item.found}</td><td>${item.empty}</td><td>${item.other}</td></tr>`).join('');
  const reportDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GIS POS menu live prompt test</title><style>
    :root{font:15px/1.5 system-ui,sans-serif;color:#183047;background:#f4f7fb}body{margin:0;padding:28px}main{max-width:1600px;margin:auto;background:white;border:1px solid #dce4ef;border-radius:14px;padding:24px;box-shadow:0 8px 24px #203a5512}h1{margin:0 0 8px;font-size:26px}.note{color:#53697c}.summary{display:flex;gap:16px;flex-wrap:wrap;margin:18px 0}.summary span{background:#edf3fa;padding:8px 12px;border-radius:8px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border-bottom:1px solid #e3eaf2;padding:9px;text-align:left;vertical-align:top}th{position:sticky;top:0;background:#edf3fa;z-index:1}td:nth-child(1),td:nth-child(5){white-space:nowrap}small{display:block;color:#5f7284;margin-top:4px}code{white-space:pre-wrap;overflow-wrap:anywhere}.status-results{color:#087746}.status-no-records{color:#855900}.status-error,.status-permission-error,.status-tool-error,.status-ui-error,.status-route-error{color:#af2e28}.status-not-run{color:#718096}
    </style><main><h1>GIS POS menu prompt live test</h1><p class="note">Live-tested ${reportDate} · Local GIS demo3 · read-only requests · ${rows.length} catalog rows. Placeholder prompts were tested with the shown sample value; counts apply to those exact submitted values. A zero means a successful GIS response with no matching demo3 records. Permission, routing, tool, and transport failures are never counted as zero.</p><div class="summary">${summary}</div><h2>Results by module</h2><table><thead><tr><th>Module</th><th>Prompts</th><th>Found records</th><th>No matching records</th><th>Needs review</th></tr></thead><tbody>${moduleSummary}</tbody></table><div class="note">Updated after each completed prompt. Source: <code>${escapeHtml(CATALOG)}</code>.</div><h2>Prompt results</h2><table><thead><tr><th>#</th><th>Module</th><th>Prompt</th><th>Status</th><th>Records</th><th>Remark</th></tr></thead><tbody>${body}</tbody></table></main></html>`;
}

function decodeHtml(value) {
  return String(value ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'");
}

export function restoreReportRows(html, rows) {
  const tbody = html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] || '';
  for (const match of tbody.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...match[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map((cell) => decodeHtml(cell[1]));
    const index = Number(cells[0]) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= rows.length || cells.length < 6) continue;
    rows[index].status = cells[3] || 'Not run';
    rows[index].count = /^\d+$/.test(cells[4]) ? Number(cells[4]) : null;
    rows[index].evidence = cells[5] || '';
  }
}

export function classify(block, expectedPrompt) {
  const lines = block.split(/\r?\n/);
  const resultLine = lines.find((line) => line.startsWith('Table rows:')) || '';
  const tableRowsMatch = resultLine.match(/Table rows:\s*([\d,]+)/);
  const tableRows = tableRowsMatch ? Number(tableRowsMatch[1].replaceAll(',', '')) : null;
  const cards = Number(resultLine.match(/cards:\s*([\d,]+)/)?.[1]?.replaceAll(',', '') || 0);
  const empty = /empty state:\s*true/i.test(resultLine);
  const alert = /alert shown:\s*true/i.test(resultLine);
  const requestLines = lines.filter((line) => /\/faroai-chat|\/faroai-customer-birthday/.test(line));
  // Browser preflight OPTIONS requests often return 204 before the real POST.
  // Prefer a response line with the sanitized JSON summary so status/counts
  // come from the actual FaroAI API response.
  const requestLine = [...requestLines].reverse().find((line) => line.includes('{')) ?? requestLines.at(-1);
  const statusCode = Number(requestLine?.match(/=(\d{3})/)?.[1] || 0);
  const jsonStart = requestLine?.indexOf('{') ?? -1;
  let summary = null;
  if (jsonStart >= 0) { try { summary = JSON.parse(requestLine.slice(jsonStart)); } catch { /* keep the status code */ } }
  const countCandidates = [summary?.exchangeTotal, summary?.exchangeRowCount,
    summary?.purchaseOrderTotal, summary?.purchaseOrderCount, summary?.purchaseOrderRows,
    summary?.outstandingPoTotal, summary?.outstandingPoCount, summary?.productTotal, summary?.productCount,
    summary?.posMenuTotal, summary?.answerCount,
    summary?.posMenuResultPresent ? summary?.posMenuRowCount : null,
    summary?.posMenuResultPresent ? tableRows : null,
    tableRows, cards > 0 ? cards : null].filter(Number.isFinite);
  // The module API total is authoritative. A UI may show fewer rows because
  // pagination is bounded; never inflate an API total with unrelated counts.
  const authoritativeCount = [summary?.posMenuTotal,
    summary?.exchangeResultPresent ? summary?.exchangeTotal : null,
    summary?.purchaseOrderTotal, summary?.outstandingPoTotal,
    summary?.searchKeys?.includes('resultCount') ? summary?.productTotal : null,
  ].find(Number.isFinite);
  const count = Number.isFinite(authoritativeCount) ? authoritativeCount
    : countCandidates.length ? Math.max(...countCandidates) : null;
  const error = String(summary?.posMenuErrorCode || summary?.exchangeErrorCode || summary?.errorCode || summary?.answerKind || '').toLowerCase();
  const answerKind = String(summary?.answerKind || '').toLowerCase();
  let status = 'Needs review';
  let evidence = `HTTP ${statusCode || 'not observed'}`;
  if (!requestLine) { status = 'No lookup'; evidence = 'No FaroAI GIS request was observed.'; }
  else if (/gis_module_view_required|permission|unauthorized|forbidden|actor/.test(error) || answerKind === 'permission-error') {
    status = 'Permission error'; evidence += summary?.errorCode ? ` · ${summary.errorCode}` : ' · GIS View permission was denied';
  }
  else if (/gis_module_authorization_unavailable/.test(error)) {
    status = 'GIS/API error'; evidence += ' · GIS could not verify the signed-in user authorization';
  }
  else if (/tool_not|not_approved|tool_unavailable/.test(error) || answerKind === 'tool-approval-error') {
    status = 'Tool approval error'; evidence += summary?.errorCode ? ` · ${summary.errorCode}` : ' · tenant GIS tool approval is missing';
  }
  else if (/upstream|gateway|mcp_unavailable|transport/.test(error) || statusCode >= 500) { status = 'Transport error'; evidence += error ? ` · ${summary.errorCode}` : ''; }
  else if (/unsupported|invalid_request|validation/.test(error)) { status = 'Unsupported filter/detail'; evidence += ` · ${summary?.posMenuErrorCode || summary?.errorCode || error}`; }
  else if (/prompt-suggestions|suggest|did.you.mean/.test(answerKind) || summary?.intent === 'prompt_suggestions') { status = 'Route error'; evidence += ' · prompt was routed to suggestions'; }
  else if (/service-error|error|failed|unavailable/.test(answerKind) && count === null) { status = 'GIS/API error'; evidence += ` · ${answerKind}`; }
  else if (count > 0) { status = 'Found records'; evidence += ` · ${count} matching record(s) reported; visible table rows ${tableRows}, cards ${cards}`; }
  else if (empty || count === 0 || /no-purchase-orders|supplier-not-found/.test(answerKind)) { status = 'No matching records'; evidence += ' · zero matches for the submitted test value'; }
  else if (alert) { status = 'UI error'; evidence += ' · page displayed an alert'; }
  else if (statusCode >= 200 && statusCode < 300) { status = 'Needs review'; evidence += ` · no count/empty-state could be identified for “${expectedPrompt}”`; }
  // A count is meaningful only after a successful read. MCP errors often carry
  // an empty array and total=0; preserve those as errors, never as zero records.
  const recordsReturned = status === 'Found records' || status === 'No matching records';
  return { status, count: recordsReturned ? count : null, evidence };
}

export function splitCompleteBlocks(text) {
  // The previous chunk is retained starting with its Prompt: line. Recognize
  // that marker at offset zero as well as markers preceded by a newline, or
  // chunk boundaries silently drop every other prompt from the report.
  const marker = /(?:^|\n)Prompt: /gm;
  const starts = [...text.matchAll(marker)].map((m) => m.index + (m[0].startsWith('\n') ? 1 : 0));
  if (starts.length < 2) return { blocks: [], remainder: text };
  const blocks = [];
  for (let i = 0; i < starts.length - 1; i++) blocks.push(text.slice(starts[i], starts[i + 1]));
  return { blocks, remainder: text.slice(starts.at(-1)) };
}

async function main() {
  const rows = parseCatalog(await readFile(CATALOG, 'utf8'));
  if (!rows.length) throw new Error('No prompt rows were parsed from the catalog.');
  await mkdir(dirname(REPORT), { recursive: true });
  if (RESUME) {
    try { restoreReportRows(await readFile(REPORT, 'utf8'), rows); }
    catch { /* A missing report means every catalog row still needs testing. */ }
  }
  const pendingRows = RESUME
    ? rows.filter((row) => row.status === 'Not run' || /error|route|lookup|review|unsupported|no lookup/i.test(row.status))
    : rows;
  await writeFile(REPORT, tableHtml(rows));
  if (!pendingRows.length) {
    console.log(`No pending or failed prompts. Sanitized live report: ${REPORT}`);
    return;
  }
  const child = spawn(process.execPath, [HARNESS], { stdio: ['inherit', 'pipe', 'inherit'], env: {
    ...process.env, FARO_TEST_PROMPTS: pendingRows.map((row) => row.prompt).join('|'),
  } });
  let output = '';
  let activeIndex = -1;
  let writeQueue = Promise.resolve();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    if (!QUIET) process.stdout.write(chunk);
    output += chunk;
    const split = splitCompleteBlocks(output);
    output = split.remainder;
    for (const block of split.blocks) {
      const prompt = block.match(/^Prompt: (.+)$/m)?.[1]?.trim();
      const runIndex = pendingRows.findIndex((row, i) => i > activeIndex && row.prompt === prompt);
      if (runIndex < 0) continue;
      activeIndex = runIndex;
      const index = rows.indexOf(pendingRows[runIndex]);
      const outcome = classify(block, prompt);
      Object.assign(rows[index], outcome);
      writeQueue = writeQueue.then(() => writeFile(REPORT, tableHtml(rows)));
      if (QUIET) {
        process.stderr.write(`Completed ${index + 1}/${rows.length} · ${rows[index].module} · ${outcome.status} · records ${outcome.count ?? '—'}\n`);
      }
    }
  });
  const code = await new Promise((resolveCode, reject) => {
    child.once('error', reject);
    child.once('close', resolveCode);
  });
  // The harness's final prompt has no following marker, so process it on exit.
  const prompt = output.match(/(?:^|\n)Prompt: (.+)$/m)?.[1]?.trim();
  const runIndex = prompt ? pendingRows.findIndex((row, i) => i > activeIndex && row.prompt === prompt) : -1;
  if (runIndex >= 0) {
    const index = rows.indexOf(pendingRows[runIndex]);
    const outcome = classify(output.slice(output.lastIndexOf('Prompt:')), prompt);
    Object.assign(rows[index], outcome);
    if (QUIET) process.stderr.write(`Completed ${index + 1}/${rows.length} · ${rows[index].module} · ${outcome.status} · records ${outcome.count ?? '—'}\n`);
  }
  await writeQueue;
  await writeFile(REPORT, tableHtml(rows));
  console.log(`\nSanitized live report: ${REPORT}`);
  if (code !== 0) process.exitCode = Number(code) || 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(`POS menu catalog test stopped: ${error.message}`); process.exitCode = 1; });
}
