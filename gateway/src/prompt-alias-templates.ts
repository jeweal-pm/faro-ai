export const PROMPT_ALIAS_SLOT_GUIDES = [
  { name: 'period', description: 'A supported time range, such as today, last month, or 2026-12-01 to 2026-12-14.' },
  { name: 'date', description: 'One exact date or named month, such as 2026-12-14 or May 2026.' },
  { name: 'number', description: 'A user-facing record or PO number, such as PO-21. Never a database ID.' },
  { name: 'sku', description: 'A product SKU.' },
  { name: 'customer', description: 'A customer name, when the selected GIS tool supports customer filtering.' },
  { name: 'supplier', description: 'A supplier name, only where exact supplier-name search is supported.' },
  { name: 'location', description: 'A GIS location name, only where location-name search is supported.' },
  { name: 'status', description: 'A status value accepted by the selected tool.' },
  { name: 'query', description: 'Free-text search input. This slot consumes the rest of the prompt.' },
] as const;

export type PromptAliasSlotName = (typeof PROMPT_ALIAS_SLOT_GUIDES)[number]['name'];
export type PromptAliasSlotCapture = { name: PromptAliasSlotName; value: string };

type PromptAliasToken = { word: string; start: number; end: number };
type PromptAliasPart = { literal: string } | { slot: PromptAliasSlotName };

const SLOT_NAME_SET = new Set<string>(PROMPT_ALIAS_SLOT_GUIDES.map((slot) => slot.name));
const SLOT_MARKERS: Record<PromptAliasSlotName, string> = {
  period: 'zzp', date: 'zzd', number: 'zzn', sku: 'zzs', customer: 'zzc',
  supplier: 'zzu', location: 'zzl', status: 'zzt', query: 'zzq',
};
const MONTHS = 'january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec';
const THAI_MONTHS = 'มกราคม|ม\.ค\.|กุมภาพันธ์|ก\.พ\.|มีนาคม|มี\.ค\.|เมษายน|เม\.ย\.|พฤษภาคม|พ\.ค\.|มิถุนายน|มิ\.ย\.|กรกฎาคม|ก\.ค\.|สิงหาคม|ส\.ค\.|กันยายน|ก\.ย\.|ตุลาคม|ต\.ค\.|พฤศจิกายน|พ\.ย\.|ธันวาคม|ธ\.ค\.';
const MONTH = `(?:${MONTHS}|${THAI_MONTHS})`;
const PERIOD_DATE_TOOLS = new Set([
  'get_sales_report', 'search_purchase_orders', 'search_outstanding_purchase_orders',
  'search_pos_transactions', 'search_custom_orders', 'search_exchange_transactions',
  'search_refunds', 'search_reservations', 'search_receipts', 'search_repair_orders',
  'search_wishlists', 'search_customer_transactions', 'search_quotations',
  'search_gift_cards', 'search_appointments', 'search_location_zones',
]);

const SLOT_ARGUMENTS: Record<string, Partial<Record<PromptAliasSlotName, string>>> = {
  search_products: { query: 'query', sku: 'query' },
  search_purchase_orders: { number: 'query', query: 'query', status: 'status' },
  search_outstanding_purchase_orders: { number: 'search', supplier: 'supplier_query', query: 'search' },
  get_sales_report: { location: 'location_names', query: 'search' },
  search_pos_transactions: { number: 'filters.number', sku: 'filters.sku', customer: 'filters.customer_name', location: 'filters.location_name', query: 'query' },
  search_custom_orders: { number: 'filters.number', sku: 'filters.sku', customer: 'filters.customer_name', location: 'filters.location_name', query: 'query' },
  search_exchange_transactions: { number: 'filters.number', sku: 'filters.sku', customer: 'filters.customer_name', location: 'filters.location_name', query: 'query' },
  search_refunds: { number: 'filters.number', sku: 'filters.sku', customer: 'filters.customer_name', location: 'filters.location_name', query: 'query' },
  search_reservations: { number: 'filters.number', sku: 'filters.sku', customer: 'filters.customer_name', location: 'filters.location_name', query: 'query' },
  search_receipts: { number: 'filters.number', supplier: 'filters.supplier_name', location: 'filters.location_name', status: 'filters.status', query: 'query' },
  search_repair_orders: { number: 'filters.number', sku: 'filters.sku', customer: 'filters.customer_name', location: 'filters.location_name', query: 'query' },
  search_wishlists: { sku: 'filters.sku', location: 'filters.location_name', query: 'query' },
  search_customer_transactions: { number: 'filters.number', sku: 'filters.sku', customer: 'filters.customer_name', location: 'filters.location_name', query: 'query' },
  search_quotations: { number: 'filters.number', customer: 'filters.customer_name', location: 'filters.location_name', query: 'query' },
  search_gift_cards: { number: 'filters.number', location: 'filters.location_name', query: 'query' },
  search_appointments: { number: 'filters.number', customer: 'filters.customer_name', location: 'filters.location_name', status: 'filters.status', query: 'query' },
  search_location_zones: { location: 'filters.location_name', query: 'query' },
  search_customers: { customer: 'query', query: 'query', status: 'status' },
  get_inventory_stock: { sku: 'query', query: 'query' },
};

function normalizeText(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

function words(value: string): string[] {
  return normalizeText(value).split(' ').filter(Boolean);
}

function tokenize(value: string): PromptAliasToken[] {
  const result: PromptAliasToken[] = [];
  const expression = /[\p{L}\p{N}]+/gu;
  for (const match of value.matchAll(expression)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const normalized = words(match[0]);
    for (const word of normalized) result.push({ word, start, end });
  }
  return result;
}

function parseParts(template: string): PromptAliasPart[] {
  const parts: PromptAliasPart[] = [];
  const expression = /\{([a-z_]+)\}/gi;
  let cursor = 0;
  for (const match of template.matchAll(expression)) {
    const start = match.index ?? 0;
    const literalWords = words(template.slice(cursor, start));
    if (literalWords.length) parts.push({ literal: literalWords.join(' ') });
    parts.push({ slot: (match[1] ?? '').toLowerCase() as PromptAliasSlotName });
    cursor = start + match[0].length;
  }
  const trailingWords = words(template.slice(cursor));
  if (trailingWords.length) parts.push({ literal: trailingWords.join(' ') });
  return parts;
}

function hasExactDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isDateSlot(value: string): boolean {
  const phrase = value.trim().toLocaleLowerCase('en');
  if (hasExactDate(phrase)) return true;
  return new RegExp(`^(?:${MONTH})(?:\\s+(?:of\\s+)?20\\d{2})?$`, 'i').test(phrase);
}

function isRecognizedPeriod(value: string): boolean {
  const phrase = value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
  const dateRange = /^(?:(?:from|between|ตั้งแต่)\s+)?(\d{4}-\d{2}-\d{2})\s+(?:to|through|until|and|ถึง|[–—])\s+(\d{4}-\d{2}-\d{2})$/iu.exec(phrase);
  if (hasExactDate(phrase) || (dateRange && dateRange[1] && dateRange[2]
    && hasExactDate(dateRange[1]) && hasExactDate(dateRange[2]))) return true;
  if (new RegExp(`^(?:${MONTH})(?:\\s+(?:of\\s+)?20\\d{2})?$`, 'i').test(phrase)) return true;
  if (new RegExp(`^(?:in|during)\\s+(?:${MONTH})(?:\\s+(?:of\\s+)?20\\d{2})?$`, 'i').test(phrase)) return true;
  if (new RegExp(`^(?:(?:from|between)\\s+)?(?:${MONTH})(?:\\s+20\\d{2})?\\s+(?:to|through|until|and|[–—])\\s+(?:${MONTH})(?:\\s+20\\d{2})?$`, 'i').test(phrase)) return true;
  if (/^(?:today|yesterday|tomorrow|this day|wtd|mtd|qtd|ytd|daily|weekly|monthly|quarterly|yearly|annual|annually|รายวัน|รายสัปดาห์|รายเดือน|รายไตรมาส|รายปี)$/iu.test(phrase)) return true;
  if (/^(?:this|current|last|previous|next)\s+(?:calendar\s+)?(?:week|month|quarter|year)$/i.test(phrase)) return true;
  if (/^(?:week|month|quarter|year)\s+to\s+date$/i.test(phrase)) return true;
  if (/^(?:last|past)\s+\d{1,3}\s+(?:days?|weeks?|months?|quarters?|years?)$/i.test(phrase)) return true;
  if (/^(?:q[1-4](?:\s*[/ -]?\s*20\d{2})?|20\d{2}\s*q[1-4])$/i.test(phrase)) return true;
  if (/^(?:first|second|third|fourth)\s+quarter(?:\s+of)?(?:\s+20\d{2})?$/i.test(phrase)) return true;
  if (/^(?:(?:in|during|year)\s+)?20\d{2}$/i.test(phrase)) return true;
  return /^(?:วันนี้|เมื่อวาน|พรุ่งนี้|สัปดาห์นี้|อาทิตย์นี้|สัปดาห์ก่อน|อาทิตย์ก่อน|สัปดาห์หน้า|อาทิตย์หน้า|เดือนนี้|เดือนปัจจุบัน|เดือนก่อน|เดือนที่แล้ว|เดือนหน้า|ไตรมาสนี้|ไตรมาสก่อน|ไตรมาสที่แล้ว|ไตรมาสหน้า|ปีนี้|ปีก่อน|ปีที่แล้ว|ปีหน้า|ตั้งแต่ต้นสัปดาห์|ตั้งแต่ต้นเดือน|ตั้งแต่ต้นไตรมาส|ตั้งแต่ต้นปี|สะสมทั้งปี)$/u.test(phrase);
}

function normalizedStatus(targetRef: string, value: string): string | number | undefined {
  const key = normalizeText(value);
  if (targetRef === 'search_purchase_orders') {
    const statuses: Record<string, number> = {
      cancelled: 0, canceled: 0, complete: 1, completed: 1,
      pending: 2, 'pending approval': 2, approved: 3,
    };
    return statuses[key];
  }
  if (targetRef === 'search_receipts') {
    const statuses: Record<string, string> = {
      'in transit': 'In transit', received: 'Received/Completed', completed: 'Received/Completed',
      'received completed': 'Received/Completed', cancelled: 'Cancelled', canceled: 'Cancelled',
    };
    return statuses[key];
  }
  if (targetRef === 'search_customers') {
    const statuses: Record<string, string> = { active: 'active', inactive: 'inactive', all: 'all' };
    return statuses[key];
  }
  if (targetRef === 'search_appointments') return value.trim().slice(0, 40) || undefined;
  return undefined;
}

function slotValueValid(name: PromptAliasSlotName, value: string, targetRef: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > (name === 'query' ? 200 : 120)) return false;
  if (name === 'period') return isRecognizedPeriod(trimmed);
  if (name === 'date') return isDateSlot(trimmed);
  if (name === 'number' || name === 'sku') return /^[\p{L}\p{N}][\p{L}\p{N}._/-]{0,79}$/u.test(trimmed);
  if (name === 'status') return normalizedStatus(targetRef, trimmed) !== undefined;
  return true;
}

export function promptAliasTemplateError(template: string): string | null {
  const source = template.trim();
  if (!source) return 'Enter a prompt alias.';
  const matches = [...source.matchAll(/\{([^{}]*)\}/g)];
  const braceText = source.replace(/\{[^{}]*\}/g, '');
  if (/[{}]/.test(braceText)) return 'Use whole-token placeholders such as {period}; unmatched or nested braces are not supported.';
  const names = matches.map((match) => (match[1] ?? '').toLowerCase());
  const unknown = names.find((name) => !SLOT_NAME_SET.has(name));
  if (unknown) return `Unknown placeholder {${unknown}}. Choose a supported slot from the list below the alias field.`;
  if (new Set(names).size !== names.length) return 'Use each placeholder name at most once in an alias.';
  const literalWords = words(source.replace(/\{[^{}]*\}/g, ' '));
  if (literalWords.some((word) => Object.values(SLOT_MARKERS).includes(word))) return 'This alias uses a reserved internal token. Choose different literal wording.';
  for (const match of matches) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const before = source.slice(0, start).match(/[\p{L}\p{N}]$/u)?.[0];
    const after = source.slice(end).match(/^[\p{L}\p{N}]/u)?.[0];
    if (before || after) return 'Place each placeholder between word boundaries, for example `sales {period}`.';
  }
  const parts = parseParts(source);
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (!part || !('slot' in part)) continue;
    const slot = part.slot;
    if (slot === 'query' && index !== parts.length - 1) return '{query} must be the final part of an alias.';
    const previousPart = index > 0 ? parts[index - 1] : undefined;
    if (previousPart && 'slot' in previousPart) return 'Place at least one literal word between placeholders so their values are unambiguous.';
  }
  return null;
}

export function normalizePromptAliasTemplate(value: string): string {
  const marked = value.replace(/\{([a-z_]+)\}/gi, (_match, name: string) => ` ${SLOT_MARKERS[name.toLowerCase() as PromptAliasSlotName] ?? name.toLowerCase()} `);
  return normalizeText(marked);
}

export function promptAliasSlotsForTarget(targetRef: string): PromptAliasSlotName[] {
  const slots = new Set<PromptAliasSlotName>(Object.keys(SLOT_ARGUMENTS[targetRef] ?? {}) as PromptAliasSlotName[]);
  if (PERIOD_DATE_TOOLS.has(targetRef)) {
    slots.add('period');
    slots.add('date');
  }
  if (targetRef === 'base.jewelry-search' || targetRef === 'base.knowledge-answer') slots.add('query');
  if (targetRef === 'base.jewelry-search') slots.add('sku');
  return PROMPT_ALIAS_SLOT_GUIDES.map((slot) => slot.name).filter((name) => slots.has(name));
}

export function promptAliasTargetError(template: string, targetRef: string): string | null {
  const syntaxError = promptAliasTemplateError(template);
  if (syntaxError) return syntaxError;
  const usedSlots = [...template.matchAll(/\{([a-z_]+)\}/gi)].map((match) => (match[1] ?? '').toLowerCase() as PromptAliasSlotName);
  const allowed = new Set(promptAliasSlotsForTarget(targetRef));
  const unsupported = usedSlots.find((name) => !allowed.has(name));
  if (unsupported) return `{${unsupported}} is not supported by ${targetRef || 'the selected target'}. Choose one of the listed slots.`;
  return null;
}

export function matchPromptAliasTemplate(template: string, message: string, targetRef: string): {
  end: number;
  captures: PromptAliasSlotCapture[];
} | null {
  if (promptAliasTargetError(template, targetRef)) return null;
  const input = tokenize(message);
  const parts = parseParts(template);
  if (!input.length || !parts.length) return null;

  const recurse = (partIndex: number, tokenIndex: number, captures: PromptAliasSlotCapture[]): { tokenEnd: number; captures: PromptAliasSlotCapture[] } | null => {
    if (partIndex >= parts.length) return { tokenEnd: tokenIndex, captures };
    const part = parts[partIndex];
    if (!part) return null;
    if ('literal' in part) {
      const literalWords = part.literal.split(' ');
      if (literalWords.some((word, index) => input[tokenIndex + index]?.word !== word)) return null;
      return recurse(partIndex + 1, tokenIndex + literalWords.length, captures);
    }
    const isLastPart = partIndex === parts.length - 1;
    let candidateEnds = Array.from({ length: Math.min(12, input.length - tokenIndex) }, (_unused, index) => tokenIndex + index + 1);

    if (part.slot === 'number' || part.slot === 'sku') candidateEnds = candidateEnds.reverse();
    if (part.slot === 'query') candidateEnds = [input.length];
    if (isLastPart && ['customer', 'supplier', 'location', 'status'].includes(part.slot)) {
      const periodSuffixes = candidateEnds.filter((end) => {
        const endToken = input[end - 1];
        const lastToken = input.at(-1);
        return endToken !== undefined && lastToken !== undefined && end < input.length
          && isStrongPeriodSuffix(message.slice(endToken.end, lastToken.end));
      });
      if (periodSuffixes.length) candidateEnds = periodSuffixes.sort((a, b) => b - a);
      else candidateEnds = [input.length];
    }

    for (const tokenEnd of candidateEnds) {
      const firstToken = input[tokenIndex];
      const lastToken = input[tokenEnd - 1];
      if (!firstToken || !lastToken) continue;
      const value = message.slice(firstToken.start, lastToken.end).trim();
      if (!slotValueValid(part.slot, value, targetRef)) continue;
      const next = recurse(partIndex + 1, tokenEnd, [...captures, { name: part.slot, value }]);
      if (next) return next;
    }
    return null;
  };

  const matched = recurse(0, 0, []);
  if (!matched || matched.tokenEnd < 1) return null;
  const lastToken = input[matched.tokenEnd - 1];
  if (!lastToken) return null;
  return { end: lastToken.end, captures: matched.captures };
}

function isStrongPeriodSuffix(value: string): boolean {
  const phrase = value.trim().toLocaleLowerCase('en');
  if (!phrase) return false;
  return isRecognizedPeriod(phrase) && !new RegExp(`^(?:${MONTH})(?:\\s+(?:of\\s+)?20\\d{2})?$`, 'i').test(phrase);
}

export function promptAliasParametersForSlots(targetRef: string, captures: PromptAliasSlotCapture[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const slots = SLOT_ARGUMENTS[targetRef] ?? {};
  for (const capture of captures) {
    const path = slots[capture.name];
    if (!path) continue;
    let value: unknown = capture.value;
    if (capture.name === 'status') {
      value = normalizedStatus(targetRef, capture.value);
      if (value === undefined) continue;
    }
    if (path === 'location_names') {
      result.location_names = [capture.value];
      continue;
    }
    const keys = path.split('.');
    let current = result;
    for (const key of keys.slice(0, -1)) {
      const nested = current[key];
      if (!nested || typeof nested !== 'object' || Array.isArray(nested)) current[key] = {};
      current = current[key] as Record<string, unknown>;
    }
    current[keys.at(-1)!] = value;
  }
  return result;
}
