'use server';

import { tenantServerContext, tenantSessionHeaders } from './tenant-auth-context';
import { loadDocumentOcrForProcurement } from './document-import/server';

import { artifactConfig } from './artifact-service';
import { hasExplicitDocumentExport, requestedDocument, type PdfOrientation } from './chat-intent-hints';
import { isDocumentRevisionHint, type DocumentFormat, type DocumentImage, type DocumentLayout, type DocumentPlan } from './document-layout';

export type DiscoveryResult = {
  answer: string;
  promptSuggestions: string[];
  products: Array<{ id?: string; name?: string; sku?: string; productType?: string | null; price?: number | null; currency?: string | null; availability?: string | null; summary?: string | null; image?: string | null; url?: string | null }>;
  sources: Array<{ label?: string; kind?: string }>;
  search?: { resultCount?: number };
  salesReport?: { report_type: string; data: Record<string, unknown>[]; summary?: unknown; totals?: unknown; filters?: Record<string, unknown>; pagination?: Record<string, unknown> };
  purchaseOrders?: {
    total: number; offset: number; limit: number; statusFilter: number | null;
    rows: Array<{
      po_no: string; supplier_name: string | null; location_name: string | null;
      transaction_date: string | null; delivery_date: string | null;
      status: { code: number | null; name: string | null }; line_count: number;
      total_amount: number | null; currency: string | null;
      lines: Array<{ name: string | null; sku: string | null; ordered_quantity: number | null; unit_price: number | null; line_total: number | null }>;
    }>;
  };
  outstandingPurchaseOrders?: { total: number; rows: Array<{ po_no: string; supplier_name: string; location_name: string; transaction_date: string; delivery_date: string; outstanding_quantity: number | null; outstanding_amount: number | null; line_count: number; status: string }> };
  exchangeTransactions?: { filters: Record<string, unknown>; pagination: Record<string, number | boolean>; rows: Array<Record<string, string | number | null>> };
  posMenuRecords?: { module: string; title: string; total: number; offset: number; limit: number; rows: Array<Record<string, string | number | boolean | null>> };
  learningCandidateRecorded?: boolean;
};

export type DiscoveryActionResult = { ok: true; data: DiscoveryResult } | { ok: false; message: string };

export type PromptTenant = { id: string; name: string };
export type PromptApiResult<T> = { success: boolean; data?: T; error?: string; message?: string };

export async function requestArtifact(input: { format: DocumentFormat; title: string; columns: string[]; rows: (string | number | boolean | null)[][]; userRequest: string; orientation?: PdfOrientation; layout?: DocumentLayout; image?: DocumentImage; revisionOf?: string }) {
  const context = await tenantServerContext();
  if (!context) return { success: false as const, message: 'Sign in to your tenant before creating a document.' };
  const request = input.userRequest.trim();
  const formatRequested = requestedDocument(request) === input.format;
  const exportRequested = hasExplicitDocumentExport(request);
  const revisingCurrentDocument = Boolean(input.revisionOf && /^[0-9a-f-]{36}$/i.test(input.revisionOf)
    && isDocumentRevisionHint(request) && await artifactStatus(input.revisionOf) === 'completed');
  if ((!formatRequested || !exportRequested) && !revisingCurrentDocument)
    return { success: false as const, message: 'Request an export or a revision of the current document.' };
  const config = await artifactConfig(true);
  if (!config) return { success: false as const, message: 'Document creation is not configured for this tenant.' };
  try {
    const response = await fetch(new URL('/v1/artifacts', context.apiBase), { method: 'POST',
      headers: { ...tenantSessionHeaders(context, { 'content-type': 'application/json', 'x-faroai-export-requested': 'true', 'x-faroai-artifact-actor': config.actor }), },
      body: JSON.stringify({ format: input.format, title: input.title, columns: input.columns, rows: input.rows,
        ...(input.orientation ? { orientation: input.orientation } : {}),
        ...(input.layout ? { layout: input.layout } : {}),
        ...(input.image ? { image: { mime_type: input.image.mime_type, base64: input.image.base64 } } : {}) }),
      cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const body = await response.json();
    if (!response.ok || !body.success || !/^[0-9a-f-]{36}$/i.test(body.data?.id)
      || body.data?.base_skill_id !== `base.${input.format}`) return { success: false as const, message: body.message ?? 'Document creation failed.' };
    return { success: true as const, id: body.data.id as string, baseSkillId: body.data.base_skill_id as string };
  } catch { return { success: false as const, message: 'The document service is unavailable.' }; }
}

export async function requestDocumentPlan(input: { tenantId: string; message: string; format: DocumentFormat; columns: string[]; currentLayout: DocumentLayout }): Promise<{ success: true; plan: DocumentPlan } | { success: false; message: string }> {
  const response = await gisPromptRequest<DocumentPlan>(input.tenantId,
    `/tenants/${input.tenantId}/artifacts/plan`, {
      message: input.message, format: input.format, columns: input.columns, current_layout: input.currentLayout,
    });
  return response.success && response.data
    ? { success: true, plan: response.data }
    : { success: false, message: response.message ?? 'The document instruction could not be interpreted.' };
}

export async function requestProcurementAnalysis(input: {
  operation: 'count_lines' | 'count_orders' | 'sum' | 'average' | 'minimum' | 'maximum';
  field: 'quantity' | 'unit_price' | 'line_total';
  language: 'en' | 'th';
  orders: { line_count: number; lines: { quantity: number | null; unit_price: number | null; line_total: number | null }[] }[];
}) {
  const context = await tenantServerContext();
  if (!context) return { success: false as const, message: 'Sign in to your tenant before analyzing results.' };
  try {
    const response = await fetch(new URL('/v1/skills/analyze', context.apiBase), {
      method: 'POST', headers: tenantSessionHeaders(context, { 'content-type': 'application/json' }),
      body: JSON.stringify(input), cache: 'no-store', signal: AbortSignal.timeout(20_000),
    });
    const body = await response.json();
    if (!response.ok || body?.success !== true || body?.data?.base_skill_id !== 'base.data-analysis'
      || typeof body?.data?.answer !== 'string')
      return { success: false as const, message: body?.message ?? 'The data analysis skill could not complete this calculation.' };
    return { success: true as const, answer: body.data.answer, baseSkillId: body.data.base_skill_id as string };
  } catch { return { success: false as const, message: 'The data analysis service is unavailable.' }; }
}

export async function artifactStatus(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return 'failed';
  const context = await tenantServerContext();
  if (!context) return 'failed';
  const config = await artifactConfig(false);
  if (!config) return 'failed';
  try {
    const response = await fetch(new URL(`/v1/artifacts/${id}`, context.apiBase), { headers: tenantSessionHeaders(context, { 'x-faroai-artifact-actor': config.actor }), cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const body = await response.json();
    return response.ok && ['pending', 'processing', 'completed', 'failed'].includes(body?.data?.status) ? body.data.status as string : 'failed';
  } catch { return 'failed'; }
}

export async function getPromptTenant(): Promise<{ ok: true; tenant: PromptTenant } | { ok: false; message: string }> {
  const context = await tenantServerContext();
  return context ? { ok: true, tenant: { id: context.tenant.id, name: context.tenant.name } }
    : { ok: false, message: 'Sign in to your tenant to continue.' };
}

export async function gisPromptRequest<T>(tenantId: string, path: string, body: unknown, timeoutMs = 125_000): Promise<PromptApiResult<T>> {
  const context = await tenantServerContext();
  if (!context || tenantId !== context.tenant.id) return { success: false, error: 'unauthorized', message: 'Sign in to the matching tenant to continue.' };
  // Keep this server action limited to the prompt's GIS and generated-document workflows.
  const allowedPath = new RegExp(`^/tenants/${context.tenant.id}/(?:product-creation/(?:drafts|tool)|procurement/(?:assistant|confirm)|customers/assistant|artifacts/plan)$`, 'i');
  if (!allowedPath.test(path)) return { success: false, error: 'invalid_request', message: 'This GIS operation is not available from the prompt.' };
  try {
    const response = await fetch(new URL(`/admin/v1${path}`, context.apiBase), {
      method: 'POST', headers: tenantSessionHeaders(context, { 'content-type': 'application/json' }),
      body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(timeoutMs),
    });
    return await response.json() as PromptApiResult<T>;
  } catch {
    return { success: false, error: 'service_unavailable', message: 'FaroAI could not reach the GIS workflow service.' };
  }
}

export type CustomerBirthdayLookup = {
  customers: Array<{
    name: string; date_of_birth: { day?: number; month?: number; year?: number } | null;
    next_birthday?: string | null; age: number | null;
    email: string | null; phone: string | null;
    address: { address: string | null; city: string | null; state: string | null; zipcode: string | null; country: string | null } | null;
  }>;
  total: number; limit: number; offset: number; has_more: boolean;
  filters: Record<string, string | number | boolean>;
};

export async function requestCustomerBirthdayLookup(tenantId: string, message: string): Promise<PromptApiResult<CustomerBirthdayLookup>> {
  const prompt = message.trim();
  if (!prompt || prompt.length > 500) return { success: false, error: 'invalid_request', message: 'Enter a customer name or a supported birthday question.' };
  return gisPromptRequest<CustomerBirthdayLookup>(tenantId, `/tenants/${tenantId}/customers/assistant`, { message: prompt }, 40_000);
}

export async function requestDocumentProcurement<T>(input: {
  tenantId: string; documentJobId: string; message: string; history?: Record<string, unknown>[];
}): Promise<PromptApiResult<T>> {
  const context = await tenantServerContext();
  if (!context || context.tenant.id !== input.tenantId)
    return { success: false, error: 'unauthorized', message: 'Sign in to the tenant that uploaded this document.' };
  const message = input.message.trim();
  if (!message || message.length > 1500 || !/^[0-9a-f-]{36}$/i.test(input.documentJobId))
    return { success: false, error: 'invalid_request', message: 'The document request is invalid.' };
  const document = await loadDocumentOcrForProcurement(input.documentJobId);
  if (!document.success) return { success: false, error: 'document_unavailable', message: document.message };
  return gisPromptRequest<T>(input.tenantId, `/tenants/${input.tenantId}/procurement/assistant`, {
    message,
    history: input.history ?? [],
    document_context: document.text,
    document_analysis_consented: true,
  }, 125_000);
}

function safeProductUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function publicProducts(value: unknown): DiscoveryResult['products'] {
  if (!Array.isArray(value)) return [];
  const products: DiscoveryResult['products'] = [];
  const seen = new Set<string>();
  for (const entry of value.slice(0, 8)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === 'string' && item.id.length <= 120 ? item.id.trim() : '';
    const name = typeof item.name === 'string' && item.name.length <= 200 ? item.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const price = typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0 && item.price <= 1_000_000_000 ? item.price : null;
    const currency = typeof item.currency === 'string' && /^[A-Z]{3}$/.test(item.currency) ? item.currency : null;
    products.push({
      id,
      name,
      sku: typeof item.sku === 'string' && item.sku.length <= 120 ? item.sku : undefined,
      productType: typeof item.productType === 'string' && item.productType.length <= 80 ? item.productType : null,
      price: currency ? price : null,
      currency: currency && price !== null ? currency : null,
      availability: typeof item.availability === 'string' && item.availability.length <= 80 ? item.availability : null,
      summary: typeof item.summary === 'string' && item.summary.length <= 500 ? item.summary : null,
      image: safeProductUrl(item.image),
      url: safeProductUrl(item.url),
    });
  }
  return products;
}

function publicSalesReport(value: unknown): DiscoveryResult['salesReport'] {
  const allowed = new Set(['sales_by_sku', 'sales_by_metal', 'sales_by_metal_and_stone', 'sales_by_stone', 'sales_by_size',
    'sales_by_collection', 'sales_by_style', 'sales_by_salesperson', 'sales_by_item', 'sales_by_stock_aging']);
  if (typeof value !== 'object' || value === null) return undefined;
  const report = value as Record<string, unknown>;
  if (typeof report.report_type !== 'string' || !allowed.has(report.report_type) || !Array.isArray(report.data)) return undefined;
  const safeRows = report.data.slice(0, 100).filter((row): row is Record<string, unknown> =>
    typeof row === 'object' && row !== null && !Array.isArray(row)).map((row) => {
      const output: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(row).slice(0, 40)) {
        if (typeof key !== 'string' || key.length > 80) continue;
        if (item === null || typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')
          output[key] = typeof item === 'string' ? item.slice(0, 500) : item;
        else if (Array.isArray(item)) output[key] = item.slice(0, 30);
        else if (typeof item === 'object') output[key] = JSON.stringify(item).slice(0, 1000);
      }
      return output;
    });
  return {
    report_type: report.report_type,
    data: safeRows,
    summary: report.summary,
    totals: report.totals,
    filters: typeof report.filters === 'object' && report.filters !== null ? report.filters as Record<string, unknown> : undefined,
    pagination: typeof report.pagination === 'object' && report.pagination !== null ? report.pagination as Record<string, unknown> : undefined,
  };
}

function publicPromptSuggestions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const suggestions: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const suggestion = item.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').trim();
    if (!suggestion || suggestion.length > 120 || seen.has(suggestion)) continue;
    seen.add(suggestion);
    suggestions.push(suggestion);
    if (suggestions.length === 4) break;
  }
  return suggestions;
}

function publicOutstandingPurchaseOrders(value: unknown): DiscoveryResult['outstandingPurchaseOrders'] {
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.rows)) return undefined;
  const rows = record.rows.slice(0, 100).filter((row): row is Record<string, unknown> =>
    typeof row === 'object' && row !== null && !Array.isArray(row)).map((row) => ({
      po_no: typeof row.po_no === 'string' ? row.po_no.slice(0, 80) : '',
      supplier_name: typeof row.supplier_name === 'string' ? row.supplier_name.slice(0, 120) : '',
      location_name: typeof row.location_name === 'string' ? row.location_name.slice(0, 120) : '',
      transaction_date: typeof row.transaction_date === 'string' ? row.transaction_date.slice(0, 40) : '',
      delivery_date: typeof row.delivery_date === 'string' ? row.delivery_date.slice(0, 40) : '',
      outstanding_quantity: typeof row.outstanding_quantity === 'number' && Number.isFinite(row.outstanding_quantity) ? row.outstanding_quantity : null,
      outstanding_amount: typeof row.outstanding_amount === 'number' && Number.isFinite(row.outstanding_amount) ? row.outstanding_amount : null,
      line_count: typeof row.line_count === 'number' && Number.isInteger(row.line_count) ? Math.max(0, row.line_count) : 0,
      status: typeof row.status === 'string' ? row.status.slice(0, 60) : '',
    }));
  return { total: typeof record.total === 'number' && Number.isInteger(record.total) ? Math.max(0, record.total) : rows.length, rows };
}

function publicPurchaseOrders(value: unknown): DiscoveryResult['purchaseOrders'] {
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.rows)) return undefined;
  const rows = record.rows.slice(0, 20).filter((row): row is Record<string, unknown> =>
    typeof row === 'object' && row !== null && !Array.isArray(row)).map((row) => {
    const rawStatus = typeof row.status === 'object' && row.status !== null
      ? row.status as Record<string, unknown> : {};
    const lines = Array.isArray(row.lines) ? row.lines.slice(0, 100).filter((line): line is Record<string, unknown> =>
      typeof line === 'object' && line !== null && !Array.isArray(line)).map((line) => ({
      name: typeof line.name === 'string' ? line.name.slice(0, 200) : null,
      sku: typeof line.SKU === 'string' ? line.SKU.slice(0, 100) : null,
      ordered_quantity: typeof line.ordered_quantity === 'number' && Number.isFinite(line.ordered_quantity) ? line.ordered_quantity : null,
      unit_price: typeof line.unit_price === 'number' && Number.isFinite(line.unit_price) ? line.unit_price : null,
      line_total: typeof line.line_total === 'number' && Number.isFinite(line.line_total) ? line.line_total : null,
    })) : [];
    return {
      po_no: typeof row.po_no === 'string' ? row.po_no.slice(0, 80) : '',
      supplier_name: typeof row.supplier_name === 'string' ? row.supplier_name.slice(0, 160) : null,
      location_name: typeof row.location_name === 'string' ? row.location_name.slice(0, 160) : null,
      transaction_date: typeof row.transaction_date === 'string' ? row.transaction_date.slice(0, 40) : null,
      delivery_date: typeof row.delivery_date === 'string' ? row.delivery_date.slice(0, 40) : null,
      status: {
        code: typeof rawStatus.code === 'number' && Number.isInteger(rawStatus.code) ? rawStatus.code : null,
        name: typeof rawStatus.name === 'string' ? rawStatus.name.slice(0, 60) : null,
      },
      line_count: typeof row.line_count === 'number' && Number.isInteger(row.line_count) ? Math.max(0, row.line_count) : lines.length,
      total_amount: typeof row.total_amount === 'number' && Number.isFinite(row.total_amount) ? row.total_amount : null,
      currency: typeof row.currency === 'string' ? row.currency.slice(0, 12) : null,
      lines,
    };
  });
  return {
    total: typeof record.total === 'number' && Number.isInteger(record.total) ? Math.max(0, record.total) : rows.length,
    offset: typeof record.offset === 'number' && Number.isInteger(record.offset) ? Math.max(0, record.offset) : 0,
    limit: typeof record.limit === 'number' && Number.isInteger(record.limit) ? Math.min(20, Math.max(1, record.limit)) : 20,
    statusFilter: typeof record.status_filter === 'number' && Number.isInteger(record.status_filter) ? record.status_filter : null,
    rows,
  };
}

function publicExchangeTransactions(value: unknown): DiscoveryResult['exchangeTransactions'] {
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  if (record.transaction_type !== 'exchange_order' || !Array.isArray(record.transactions)) return undefined;
  const allowed = new Set(['transaction_number', 'date', 'sku', 'stock_id', 'metal', 'stones', 'size', 'quantity', 'unit_price', 'line_amount', 'item_summary', 'product_name', 'status', 'location', 'customer', 'cashier']);
  const rows = record.transactions.slice(0, 100).filter((row): row is Record<string, unknown> =>
    typeof row === 'object' && row !== null && !Array.isArray(row)).map((row) => {
    const safe: Record<string, string | number | null> = {};
    for (const [key, item] of Object.entries(row)) {
      if (!allowed.has(key)) continue;
      if (item === null || typeof item === 'number' || typeof item === 'string') safe[key] = typeof item === 'string' ? item.slice(0, 200) : item;
    }
    return safe;
  });
  const rawPagination = typeof record.pagination === 'object' && record.pagination !== null
    ? record.pagination as Record<string, unknown> : {};
  const pagination: Record<string, number | boolean> = {};
  for (const key of ['page', 'limit', 'total_transactions', 'page_transactions', 'page_lines', 'total_pages', 'has_next', 'has_prev']) {
    const item = rawPagination[key];
    if (typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item))) pagination[key] = item;
  }
  return {
    filters: typeof record.filters === 'object' && record.filters !== null ? record.filters as Record<string, unknown> : {},
    pagination,
    rows,
  };
}

const POS_MENU_MODULES = new Set([
  'pos', 'custom', 'exchange', 'refund', 'reserve', 'receive', 'repair', 'wishlist',
  'customer', 'quotation', 'catalog', 'gift_card', 'appointment', 'zone', 'quickview',
]);
const POS_MENU_FIELDS = new Set([
  'id', 'reference', 'number', 'transaction_number', 'order_number', 'order_no', 'date',
  'transaction_date', 'due_date', 'delivery_date', 'expiry_date', 'status', 'type', 'sku',
  'product_name', 'item_name', 'quantity', 'unit_price', 'amount', 'total', 'balance',
  'location', 'location_name', 'staff_name', 'cashier', 'customer_name', 'payment_method',
  'discount', 'tax', 'currency', 'created_at', 'updated_at', 'line_count', 'item_count',
  'deposit', 'remaining_amount', 'available_quantity', 'on_hand', 'serial_number',
  'location_id', 'stock_id', 'item_summary', 'cashier_name', 'register_name', 'terminal_name',
  'channel', 'tender_type', 'tender_amount', 'subtotal', 'tax_total', 'discount_total', 'total_amount',
  'production_stage', 'workshop', 'linked_reference', 'refund_reason_code', 'pickup_date', 'hold_until',
  'received_quantity', 'expected_quantity', 'quantity_difference', 'supplier_reference', 'delivery_note',
  'lot_number', 'batch_number', 'inspection_status', 'warranty_status', 'parts_summary', 'labor_amount',
  'purchase_count', 'last_purchase_date', 'lifetime_spend', 'open_balance', 'loyalty_balance',
  'credit_note_amount', 'average_order_value', 'salesperson_name', 'revision_count', 'acceptance_status',
  'redemption_count', 'masked_card_number', 'appointment_date', 'start_time', 'end_time',
  'duration_minutes', 'arrival_status', 'zone_name', 'zone_capacity', 'occupied_quantity', 'occupancy_percent',
  'service', 'count', 'result_count', 'purchase_status', 'payment_status', 'transaction_type',
  'card_balance', 'deposit_amount', 'remaining_quantity', 'quantity_on_hand', 'reserved_quantity',
]);

function publicPosMenuRecords(value: unknown): DiscoveryResult['posMenuRecords'] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.module !== 'string' || !POS_MENU_MODULES.has(record.module) || !Array.isArray(record.rows)) return undefined;
  const total = typeof record.total === 'number' && Number.isInteger(record.total) && record.total >= 0
    ? record.total : record.rows.length;
  const offset = typeof record.offset === 'number' && Number.isInteger(record.offset) && record.offset >= 0
    ? record.offset : 0;
  const limit = typeof record.limit === 'number' && Number.isInteger(record.limit) && record.limit >= 1
    ? Math.min(record.limit, 100) : 20;
  const rows = record.rows.slice(0, 100).filter((row): row is Record<string, unknown> =>
    typeof row === 'object' && row !== null && !Array.isArray(row)).map((row) => {
    const safe: Record<string, string | number | boolean | null> = {};
    for (const [key, item] of Object.entries(row)) {
      if (!POS_MENU_FIELDS.has(key)) continue;
      if (item === null || typeof item === 'number' || typeof item === 'boolean') safe[key] = item;
      else if (typeof item === 'string') safe[key] = item.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').slice(0, 200);
    }
    return safe;
  });
  return {
    module: record.module,
    title: typeof record.title === 'string' ? record.title.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').trim().slice(0, 120) : 'GIS records',
    total,
    offset,
    limit,
    rows,
  };
}

export async function askFaro(input: {
  message: string;
  consented: boolean;
  knowledgeImprovementConsented: boolean;
  trainingLocalConsented: boolean;
  trainingSharedConsented: boolean;
  state: Record<string, string | number | Record<string, string>>;
  image?: { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' };
}): Promise<DiscoveryActionResult> {
  if (!input.consented) return { ok: false, message: 'Please accept the AI chat notice before searching.' };
  if (typeof input.message !== 'string' || input.message.trim().length < 1 || input.message.length > 500) {
    return { ok: false, message: 'Enter a question of up to 500 characters.' };
  }

  const context = await tenantServerContext();
  if (!context) return { ok: false, message: 'Sign in to your tenant before searching.' };
  const localTrainingConsent = input.trainingLocalConsented
    && process.env.FAROAI_LOCAL_LLM_ENABLED === 'true';
  const sharedTrainingConsent = false;

  try {
    const response = await fetch(new URL('/v1/chat', context.apiBase), {
      method: 'POST',
      headers: tenantSessionHeaders(context, {
        'content-type': 'application/json',
        'x-faroai-ai-chat-consent': 'true',
        'x-faroai-ai-improve-consent': String(input.knowledgeImprovementConsented),
        'x-faroai-ai-training-local-consent': String(localTrainingConsent),
        'x-faroai-ai-training-shared-consent': String(sharedTrainingConsent),
      }),
      body: JSON.stringify({
        message: input.message.trim(), history: [], state: input.state,
        ...(input.image ? { image_base64: input.image.base64, image_media_type: input.image.mediaType } : {}),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(input.image ? 70_000 : 35_000),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok || !body || typeof body !== 'object') {
      const detail = body && typeof body === 'object' && 'message' in body && typeof body.message === 'string' ? body.message : '';
      const code = body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string' ? body.detail : '';
      if (code === 'gis_module_authorization_unavailable')
        return { ok: false, message: 'FaroAI needs a current GIS user identity to verify this menu permission. Open the GIS connection from a signed-in GIS session, then try again.' };
      if (code === 'gis_module_view_required')
        return { ok: false, message: 'The signed-in GIS user does not have View permission for this menu.' };
      return { ok: false, message: detail || (response.status === 429 ? 'Please wait a moment and try again.' : 'FaroAI could not complete that search. Please try again.') };
    }
    const record = body as Record<string, unknown>;
    return {
      ok: true,
      data: {
        answer: typeof record.answer === 'string' ? record.answer : 'No verified answer was returned.',
        promptSuggestions: publicPromptSuggestions(record.prompt_suggestions),
        products: publicProducts(record.products),
        purchaseOrders: publicPurchaseOrders(record.purchase_orders),
        outstandingPurchaseOrders: publicOutstandingPurchaseOrders(record.outstanding_purchase_orders),
        salesReport: publicSalesReport(record.sales_report),
        exchangeTransactions: publicExchangeTransactions(record.exchange_transactions),
        posMenuRecords: publicPosMenuRecords(record.pos_menu_records),
        sources: Array.isArray(record.sources) ? record.sources as DiscoveryResult['sources'] : [],
        search: typeof record.search === 'object' && record.search !== null ? record.search as DiscoveryResult['search'] : undefined,
        learningCandidateRecorded: record.learning_candidate_recorded === true,
      },
    };
  } catch {
    return { ok: false, message: 'FaroAI is temporarily unavailable. Please try again.' };
  }
}
