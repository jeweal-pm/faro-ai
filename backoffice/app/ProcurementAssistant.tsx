'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Filter, LayoutGrid, LoaderCircle, Paperclip, Pencil, Send, Table2, X } from 'lucide-react';
import { artifactStatus, getPromptTenant, gisPromptRequest, requestArtifact, requestDocumentPlan, requestDocumentProcurement, requestProcurementAnalysis } from './actions';
import { hasExplicitDocumentExport, hasExportScope, requestedDocument, requestedPdfOrientation } from './chat-intent-hints';
import { documentLinkLabel, isDocumentRevisionHint, needsDocumentModel, PO_DOCUMENT_COLUMNS,
  type DocumentFormat, type DocumentImage, type DocumentLayout } from './document-layout';
import { parseProcurementAnalysisPrompt } from './procurement-analysis';

type Tenant = { id: string; name: string; status: string };
type PurchaseOrderLine = {
  product_name: string; sku: string; quantity: number | null; unit_price: number | null; line_total: number | null;
  image?: string | null; image_url?: string | null; product_image?: string | null; product_image_url?: string | null;
};
type PurchaseOrderDisplay = {
  po_number: string; supplier_name: string; status: string; date: string | null; delivery_date: string | null;
  line_count: number; total_quantity: number | null; total_amount: number | null; lines: PurchaseOrderLine[];
  filtered?: boolean; filter_label?: string;
};
type Message = { role: 'user' | 'assistant'; text: string; promptSuggestions?: string[]; purchaseOrders?: PurchaseOrderDisplay[]; sourcePurchaseOrders?: PurchaseOrderDisplay[]; language?: 'th' | 'en'; historyAfter?: ModelMessage[]; artifactId?: string; artifactFormat?: string; artifactLabel?: string; baseSkillId?: string };
type ArtifactSnapshot = { id: string; orders: PurchaseOrderDisplay[]; format: DocumentFormat; title: string;
  orientation?: 'portrait' | 'landscape'; layout: DocumentLayout; image?: DocumentImage; version: number };
type PendingConfirmation = { draft_id: string; kind: 'create_purchase_order' | 'receive_inventory' | 'create_voucher_type' | 'create_supplier' | 'create_location' | 'activate_supplier'; preview: Record<string, unknown>; expires_in_seconds: number };
type ModelMessage = Record<string, unknown>;
type ApiResult<T> = { success: boolean; data?: T; error?: string; message?: string };

type PoLineFilter = { field: 'unit_price' | 'quantity' | 'line_total'; operator: '<' | '<=' | '>' | '>=' | '='; value: number; label: string };

function parsePoLineFilter(prompt: string): PoLineFilter | null {
  const normalized = prompt.trim().replaceAll(',', '');
  const comparison = normalized.match(/<=|>=|≤|≥|<|>|\b(?:not more than|no greater than|not greater than|not less than|not higher than|not lower than|no higher than|no lower than|at most|no more than|not over|up to|less than|lower than|below|under|cheaper than|at least|no less than|greater than|higher than|more than|above|over)\b|(?:ไม่เกิน|ไม่มากกว่า|น้อยกว่า|ต่ำกว่า|ไม่น้อยกว่า|อย่างน้อย|มากกว่า|สูงกว่า|เกิน)/i);
  if (!comparison || comparison.index === undefined) return null;
  const valueMatch = normalized.slice(comparison.index + comparison[0].length).match(/^\s*(?:[$€£]\s*)?(\d+(?:\.\d+)?)/);
  if (!valueMatch) return null;
  const value = Number(valueMatch[1]);
  if (!Number.isFinite(value)) return null;

  const operatorText = comparison[0].toLowerCase();
  let operator: PoLineFilter['operator'];
  if (operatorText === '<' || operatorText === '≤' || /^(?:not more than|no greater than|not greater than|not higher than|no higher than|at most|no more than|not over|up to|ไม่เกิน|ไม่มากกว่า)$/.test(operatorText)) operator = operatorText === '<' ? '<' : '<=';
  else if (operatorText === '>' || /^(?:not less than|not lower than|no lower than|at least|no less than|ไม่น้อยกว่า|อย่างน้อย)$/.test(operatorText)) operator = operatorText === '>' ? '>' : '>=';
  else if (operatorText === '<=') operator = '<=';
  else if (operatorText === '>=') operator = '>=';
  else if (/^(?:greater than|higher than|more than|above|over|มากกว่า|สูงกว่า|เกิน)$/.test(operatorText)) operator = '>';
  else operator = '<';

  const context = normalized.slice(0, comparison.index).toLowerCase();
  const field: PoLineFilter['field'] = /(?:line\s*(?:total|amount)|total\s*per\s*line|ยอดต่อรายการ|ยอดรวมต่อรายการ)/i.test(context)
    ? 'line_total'
    : /(?:\b(?:qty|quantity|units)\b|\bnumber\s+of\s+units\b|จำนวน)/i.test(context)
      ? 'quantity'
      : 'unit_price';
  return { field, operator, value, label: `${field === 'unit_price' ? 'Unit price' : field === 'quantity' ? 'Quantity' : 'Line amount'} ${operator} ${formatPoNumber(value)}` };
}

function applyPoLineFilter(orders: PurchaseOrderDisplay[], filter: PoLineFilter): PurchaseOrderDisplay[] {
  return orders.map((order) => {
    const lines = order.lines.filter((line) => {
      const candidate = line[filter.field];
      if (candidate === null || !Number.isFinite(candidate)) return false;
      if (filter.operator === '<') return candidate < filter.value;
      if (filter.operator === '<=') return candidate <= filter.value;
      if (filter.operator === '>') return candidate > filter.value;
      if (filter.operator === '>=') return candidate >= filter.value;
      return candidate === filter.value;
    });
    const quantityKnown = lines.every((line) => line.quantity !== null);
    const amountKnown = lines.every((line) => line.line_total !== null);
    return {
      ...order,
      lines,
      line_count: lines.length,
      total_quantity: quantityKnown ? lines.reduce((sum, line) => sum + (line.quantity ?? 0), 0) : null,
      total_amount: amountKnown ? lines.reduce((sum, line) => sum + (line.line_total ?? 0), 0) : null,
      filtered: true,
      filter_label: filter.label,
    };
  });
}

function localizePoFilterLabel(filter: PoLineFilter, language: 'th' | 'en') {
  if (language === 'en') return filter.label;
  const field = filter.field === 'unit_price' ? 'ราคาต่อหน่วย' : filter.field === 'quantity' ? 'จำนวน' : 'ยอดต่อรายการ';
  const operator = filter.operator === '<' ? 'น้อยกว่า' : filter.operator === '<=' ? 'ไม่เกิน' : filter.operator === '>' ? 'มากกว่า' : filter.operator === '>=' ? 'อย่างน้อย' : 'เท่ากับ';
  return `${field} ${operator} ${formatPoNumber(filter.value)}`;
}

function isPoContextFollowUp(prompt: string) {
  if (/\b(?:create|make|raise|receive|approve|cancel)\b|(?:สร้าง|เปิด|รับสินค้า|รับของ|อนุมัติ|ยกเลิก)/i.test(prompt)) return false;
  return /\b(?:only|filter|under|over|below|above|less|more|price|quantity|qty|items?|lines?|those|these|them|status|supplier|sort)\b|(?:เฉพาะ|กรอง|ต่ำกว่า|มากกว่า|ไม่เกิน|อย่างน้อย|จำนวน|รายการ|สินค้า|ราคา|สถานะ|ผู้ขาย|เรียง)/i.test(prompt);
}

function formatPoNumber(value: number | null) {
  if (value === null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
}

function formatPoDate(value: string | null) {
  if (!value) return '—';
  return value.includes('T') ? value.slice(0, value.indexOf('T')) : value;
}

function formatPoStatus(value: string, language: 'th' | 'en') {
  if (language !== 'th') return value || 'Status unavailable';
  const status = value.trim().toLowerCase();
  if (status.includes('pending')) return 'รออนุมัติ';
  if (status.includes('approved')) return 'อนุมัติแล้ว';
  if (status.includes('completed')) return 'เสร็จสมบูรณ์';
  if (status.includes('cancel')) return 'ยกเลิก';
  return value || 'ไม่ระบุสถานะ';
}

function baseSkillLabel(skillId: string, language: 'th' | 'en') {
  const labels: Record<string, { th: string; en: string }> = {
    'base.data-analysis': { th: 'วิเคราะห์ข้อมูล', en: 'Data analysis' },
    'base.pdf': { th: 'สร้าง PDF', en: 'PDF' },
    'base.xlsx': { th: 'สร้าง Excel', en: 'Excel' },
    'base.docx': { th: 'สร้าง Word', en: 'Word' },
  };
  const label = labels[skillId];
  return label ? `Base Skill · ${label[language]}` : null;
}

type PurchaseOrderView = 'cards' | 'table';

const productImagePlaceholder = '/images/product-image-placeholder.webp';

function PurchaseOrderProductImage({ line, compact = false }: { line: PurchaseOrderLine; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  const source = line.product_image_url || line.image_url || line.product_image || line.image;
  const src = !failed && source ? source : productImagePlaceholder;
  return <div className={`procurement-po-product-image${compact ? ' is-compact' : ''}`}>
    {/* GIS image URLs can expire or reject browser requests, so fall back on load errors too. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt={line.product_name ? `${line.product_name} product` : 'Product'} onError={() => {
      if (src !== productImagePlaceholder) setFailed(true);
    }} />
  </div>;
}

function PurchaseOrderResults({
  orders, language, view, onViewChange, onDisplayedChange,
}: {
  orders: PurchaseOrderDisplay[];
  language: 'th' | 'en';
  view: PurchaseOrderView;
  onViewChange: (view: PurchaseOrderView) => void;
  onDisplayedChange: (orders: PurchaseOrderDisplay[]) => void;
}) {
  const th = language === 'th';
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterField, setFilterField] = useState<PoLineFilter['field']>('unit_price');
  const [filterOperator, setFilterOperator] = useState<PoLineFilter['operator']>('<');
  const [filterValue, setFilterValue] = useState('');
  const [appliedFilter, setAppliedFilter] = useState<PoLineFilter | null>(null);
  const visibleOrders = appliedFilter ? applyPoLineFilter(orders, appliedFilter) : orders;
  useEffect(() => { onDisplayedChange(visibleOrders); }, [orders, appliedFilter, onDisplayedChange]);
  function applyFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(filterValue);
    if (!filterValue.trim() || !Number.isFinite(value) || value < 0) return;
    const base: PoLineFilter = { field: filterField, operator: filterOperator, value, label: '' };
    setAppliedFilter({ ...base, label: localizePoFilterLabel(base, language) });
  }
  return <div className="procurement-po-results">
    <div className="procurement-po-view-toolbar" role="group" aria-label={th ? 'รูปแบบการแสดงผล' : 'Result display mode'}>
      <button type="button" className={`procurement-po-view-button procurement-po-filter-toggle${filterOpen ? ' is-active' : ''}`} onClick={() => setFilterOpen((open) => !open)} aria-label={th ? 'เปิดตัวกรองรายการ PO' : 'Open PO line filters'} aria-expanded={filterOpen} title={th ? 'กรองรายการ' : 'Filter line items'}>
        <Filter size={16} aria-hidden="true" />
      </button>
      <span>{th ? 'แสดงเป็น' : 'View as'}</span>
      <button type="button" className={`procurement-po-view-button${view === 'cards' ? ' is-active' : ''}`} onClick={() => onViewChange('cards')} aria-label={th ? 'แสดงสินค้าเป็นการ์ด' : 'Show line items as product cards'} aria-pressed={view === 'cards'} title={th ? 'การ์ดสินค้า' : 'Product cards'}>
        <LayoutGrid size={16} aria-hidden="true" />
      </button>
      <button type="button" className={`procurement-po-view-button${view === 'table' ? ' is-active' : ''}`} onClick={() => onViewChange('table')} aria-label={th ? 'แสดงเป็นตาราง' : 'Show line items as a table'} aria-pressed={view === 'table'} title={th ? 'ตาราง' : 'Table'}>
        <Table2 size={16} aria-hidden="true" />
      </button>
    </div>
    {filterOpen && <form className="procurement-po-filter-panel" onSubmit={applyFilter}>
      <label>{th ? 'กรองตาม' : 'Filter by'}<select value={filterField} onChange={(event) => setFilterField(event.target.value as PoLineFilter['field'])}>
        <option value="unit_price">{th ? 'ราคาต่อหน่วย' : 'Unit price'}</option>
        <option value="quantity">{th ? 'จำนวน' : 'Quantity'}</option>
        <option value="line_total">{th ? 'ยอดต่อรายการ' : 'Line amount'}</option>
      </select></label>
      <label>{th ? 'เงื่อนไข' : 'Condition'}<select value={filterOperator} onChange={(event) => setFilterOperator(event.target.value as PoLineFilter['operator'])}>
        <option value="<">&lt; {th ? 'น้อยกว่า' : 'less than'}</option><option value="<=">≤ {th ? 'ไม่เกิน' : 'at most'}</option>
        <option value="=">= {th ? 'เท่ากับ' : 'equals'}</option><option value=">=">≥ {th ? 'อย่างน้อย' : 'at least'}</option>
        <option value=">">&gt; {th ? 'มากกว่า' : 'greater than'}</option>
      </select></label>
      <label>{th ? 'ค่า' : 'Value'}<input type="number" min="0" step="any" value={filterValue} onChange={(event) => setFilterValue(event.target.value)} required /></label>
      <div className="procurement-po-filter-actions"><button className="primary-button compact" type="submit">{th ? 'ใช้ตัวกรอง' : 'Apply filter'}</button>
        {appliedFilter && <button className="secondary-button compact" type="button" onClick={() => { setAppliedFilter(null); setFilterValue(''); }}>{th ? 'ล้าง' : 'Clear'}</button>}
      </div>
    </form>}
    {visibleOrders.map((order, index) => <section className="procurement-po-card" key={`${order.po_number}-${index}`} aria-label={`${th ? 'ใบสั่งซื้อ' : 'Purchase order'} ${order.po_number}`}>
      <div className="procurement-po-topline">
        <div><span className="procurement-po-eyebrow">{th ? 'ใบสั่งซื้อ' : 'PURCHASE ORDER'}</span><h3>{order.po_number}</h3></div>
        <span className="procurement-po-status">{formatPoStatus(order.status, language)}</span>
      </div>
      {order.filter_label && <p className="procurement-po-filter">{th ? 'ตัวกรอง' : 'Filter'} · {order.filter_label}</p>}
      <dl className="procurement-po-meta">
        <div><dt>{th ? 'ผู้ขาย' : 'Supplier'}</dt><dd>{order.supplier_name || '—'}</dd></div>
        <div><dt>{th ? 'วันที่' : 'Date'}</dt><dd>{formatPoDate(order.date)}</dd></div>
        {order.delivery_date && <div><dt>{th ? 'กำหนดส่ง' : 'Delivery'}</dt><dd>{formatPoDate(order.delivery_date)}</dd></div>}
      </dl>
      {view === 'cards' ? <div className="procurement-po-item-grid">
        {order.lines.length ? order.lines.map((line, lineIndex) => <article className="procurement-po-item-card" key={`${line.sku}-${lineIndex}-${line.product_image_url ?? line.image_url ?? line.product_image ?? line.image ?? ''}`}>
          <PurchaseOrderProductImage line={line} />
          <h4>{line.product_name || (th ? 'ไม่ระบุชื่อสินค้า' : 'Unnamed product')}</h4>
          <p className="procurement-po-item-sku">{th ? 'SKU' : 'SKU'} · {line.sku || '—'}</p>
          <dl>
            <div><dt>{th ? 'จำนวน' : 'Quantity'}</dt><dd>{formatPoNumber(line.quantity)}</dd></div>
            <div><dt>{th ? 'ราคาต่อหน่วย' : 'Unit price'}</dt><dd>{formatPoNumber(line.unit_price)}</dd></div>
            <div className="is-total"><dt>{th ? 'รวม' : 'Amount'}</dt><dd>{formatPoNumber(line.line_total)}</dd></div>
          </dl>
        </article>) : <p className="procurement-po-empty">{th ? 'ไม่พบรายการที่ตรงกับตัวกรองนี้' : 'No line items match this filter.'}</p>}
      </div> : <div className="procurement-po-table-wrap">
        <table className="procurement-po-table">
          <thead><tr>
            <th scope="col" aria-label={th ? 'รูปสินค้า' : 'Product image'} />
            <th scope="col">{th ? 'สินค้า' : 'Product'}</th>
            <th scope="col">SKU</th>
            <th scope="col" className="numeric">{th ? 'จำนวน' : 'Qty'}</th>
            <th scope="col" className="numeric">{th ? 'ราคาต่อหน่วย' : 'Unit price'}</th>
            <th scope="col" className="numeric">{th ? 'รวม' : 'Amount'}</th>
          </tr></thead>
          <tbody>{order.lines.length ? order.lines.map((line, lineIndex) => <tr key={`${line.sku}-${lineIndex}-${line.product_image_url ?? line.image_url ?? line.product_image ?? line.image ?? ''}`}>
            <td className="procurement-po-image-cell"><PurchaseOrderProductImage line={line} compact /></td>
            <td className="procurement-po-product">{line.product_name || (th ? 'ไม่ระบุชื่อสินค้า' : 'Unnamed product')}</td>
            <td className="procurement-po-sku">{line.sku || '—'}</td>
            <td className="numeric">{formatPoNumber(line.quantity)}</td>
            <td className="numeric">{formatPoNumber(line.unit_price)}</td>
            <td className="numeric procurement-po-line-total">{formatPoNumber(line.line_total)}</td>
          </tr>) : <tr><td colSpan={6} className="procurement-po-empty">{th ? 'ไม่พบรายการที่ตรงกับตัวกรองนี้' : 'No line items match this filter.'}</td></tr>}</tbody>
          <tfoot><tr>
            <th scope="row" colSpan={3}>{order.filtered ? (th ? 'รวมรายการที่ตรงเงื่อนไข' : 'Filtered total') : (th ? 'รวมทั้งหมด' : 'Total')}</th>
            <td className="numeric">{formatPoNumber(order.total_quantity)}</td>
            <td />
            <td className="numeric procurement-po-grand-total">{formatPoNumber(order.total_amount)}</td>
          </tr></tfoot>
        </table>
      </div>}
      <p className="procurement-po-footnote">{order.filtered
        ? (th ? `พบ ${order.line_count} รายการที่ตรงเงื่อนไข` : `${order.line_count} matching line items`)
        : (th ? `ทั้งหมด ${order.line_count} รายการ` : `${order.line_count} line items`)}</p>
    </section>)}
  </div>;
}

async function api<T>(tenantId: string, path: string, body: unknown): Promise<ApiResult<T>> {
  return await gisPromptRequest<T>(tenantId, path, body);
}

function stripIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripIds);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !(/(^id$|_id$|^main_po_product_id$|^product_id$)/i.test(key)))
    .map(([key, child]) => [key, stripIds(child)]));
}

export default function ProcurementAssistant({ initialPrompt, documentJobId, onCancel }: { initialPrompt: string; documentJobId?: string | null; onCancel: () => void }) {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantId, setTenantId] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<Message[]>(initialPrompt ? [{ role: 'user', text: initialPrompt }] : []);
  const [modelHistory, setModelHistory] = useState<ModelMessage[]>([]);
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const [input, setInput] = useState('');
  const [purchaseOrderView, setPurchaseOrderView] = useState<PurchaseOrderView>('cards');
  const [documentImage, setDocumentImage] = useState<DocumentImage | null>(null);
  const [editingMessageIndex, setEditingMessageIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const documentContextPending = useRef(Boolean(documentJobId));
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const documentImageInputRef = useRef<HTMLInputElement>(null);
  const visibleOrdersByMessage = useRef(new Map<number, PurchaseOrderDisplay[]>());
  const artifactSnapshots = useRef(new Map<string, ArtifactSnapshot>());

  async function selectDocumentImage(file: File | undefined) {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 256 * 1024) {
      setError('Attach a PNG or JPEG image no larger than 256 KiB.'); return;
    }
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
      reader.onerror = () => reject(new Error('The image could not be read.'));
      reader.readAsDataURL(file);
    }).catch(() => '');
    if (!base64) { setError('The image could not be read.'); return; }
    setDocumentImage({ mime_type: file.type as 'image/png' | 'image/jpeg', base64, name: file.name });
    setError('');
  }

  useEffect(() => {
    void getPromptTenant().then((result) => {
      if (!result.ok) setError(result.message);
      else {
        setTenants([{ ...result.tenant, status: 'active' }]);
        setTenantId(result.tenant.id);
      }
      setLoaded(true);
    }).catch(() => { setError('The configured GIS tenant could not be loaded.'); setLoaded(true); });
  }, []);

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [messages, busy, pending]);
  useEffect(() => { if (editingMessageIndex !== null) composerRef.current?.focus(); }, [editingMessageIndex]);

  useEffect(() => {
    if (!loaded || !tenantId || !initialPrompt.trim() || started.current) return;
    started.current = true;
    void send(initialPrompt, true);
  // The first prompt is deliberately submitted once after the active tenant is known.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, tenantId, initialPrompt]);

  async function send(message: string, alreadyShown = false, context?: { baseMessages: Message[]; history: ModelMessage[] }) {
    const normalized = message.trim();
    if (!normalized || !tenantId || busy) return;
    const baseMessages = context?.baseMessages ?? messages;
    const historyForRequest = context?.history ?? modelHistory;
    const latestPoMessageIndex = baseMessages.reduce((latest, item, index) => item.role === 'assistant' && item.purchaseOrders?.length ? index : latest, -1);
    const latestPoMessage = latestPoMessageIndex >= 0 ? baseMessages[latestPoMessageIndex] : undefined;
    const displayedOrders = latestPoMessage?.purchaseOrders;
    const previousOrders = latestPoMessage?.sourcePurchaseOrders ?? displayedOrders;
    const followUpFilter = parsePoLineFilter(normalized);
    const documentFormat = requestedDocument(normalized);
    const latestArtifactMessage = [...baseMessages].reverse().find((item) => item.artifactId);
    const lastArtifact = latestArtifactMessage?.artifactId ? artifactSnapshots.current.get(latestArtifactMessage.artifactId) : undefined;
    let transcriptBaseMessages = baseMessages;
    if (!context && previousOrders?.length && followUpFilter && isPoContextFollowUp(normalized)
      && displayedOrders?.some((order) => order.filtered)) {
      let precedingUserIndex = -1;
      for (let index = latestPoMessageIndex - 1; index >= 0; index -= 1) {
        if (baseMessages[index].role === 'user') { precedingUserIndex = index; break; }
      }
      if (precedingUserIndex >= 0) transcriptBaseMessages = baseMessages.slice(0, precedingUserIndex);
    }
    const messagePrefix: Message[] = context
      ? [...baseMessages, { role: 'user', text: normalized }]
      : alreadyShown ? messages : [...transcriptBaseMessages, { role: 'user', text: normalized }];
    const refersToLoadedResults = /\b(?:these|those|displayed|current|above|same)\b.*\b(?:po|purchase\s+orders?|results?)\b|\b(?:po|purchase\s+orders?)\s+results?\b/i.test(normalized);
    if (documentFormat && hasExplicitDocumentExport(normalized) && !displayedOrders?.length && !lastArtifact && !hasExportScope(normalized)) {
      const language = /[\u0E00-\u0E7F]/.test(normalized) ? 'th' : 'en';
      const text = language === 'th'
        ? 'ได้เลย ต้องการ PDF ของ PO ชุดไหน? ระบุผู้ขาย สถานะ หรือเลข PO ในข้อความเดียวกันได้เลย เช่น “ทำ PDF ของ PO ที่รออนุมัติของ Ham”'
        : 'Sure. Which PO results should the PDF contain? Include a supplier, status, or PO number in this message, for example: “Make a PDF of Ham’s pending POs.”';
      setMessages([...messagePrefix, { role: 'assistant', text, language }]);
      setInput(''); setError(''); setPending(null);
      return;
    }
    if (documentFormat && hasExplicitDocumentExport(normalized) && !displayedOrders?.length && !lastArtifact && refersToLoadedResults) {
      const language = /[\u0E00-\u0E7F]/.test(normalized) ? 'th' : 'en';
      const text = language === 'th'
        ? 'ฉันยังไม่มีบรรทัด PO โหลดอยู่ในแชทนี้เพื่อทำไฟล์ กรุณาระบุผู้ขายหรือเลข PO ให้ค้นพร้อมชนิดไฟล์ใน prompt เดียว เช่น “Find Aurora Gemstone’s approved POs and export them as PDF.”'
        : 'I do not have PO lines loaded in this chat to export. Include the supplier or PO number and file format in one prompt, for example: “Find Aurora Gemstone’s approved POs and export them as PDF.”';
      setMessages([...messagePrefix, { role: 'assistant', text, language }]);
      setInput(''); setError(''); setPending(null);
      return;
    }
    const makeDocument = async (orders: PurchaseOrderDisplay[], format: DocumentFormat, userRequest: string,
      previous?: ArtifactSnapshot) => {
      const rows = orders.flatMap((order) => order.lines.map((line) => [order.po_number, order.supplier_name, order.date, order.status,
        line.product_name, line.sku, line.quantity, line.unit_price, line.line_total]));
      if (!rows.length) throw new Error(/[\u0E00-\u0E7F]/.test(userRequest)
        ? 'ไม่มีบรรทัดสินค้า PO ที่โหลดได้ จึงไม่ได้สร้างไฟล์เปล่า กรุณาค้น PO ที่มีรายละเอียดสินค้าแล้วสั่ง export อีกครั้ง'
        : 'No PO line items were loaded, so FaroAI did not create a blank file. Search for PO details and export again.');
      if (rows.length > 500) throw new Error('The displayed results exceed the 500-row document limit; narrow the results first.');
      let orientation = requestedPdfOrientation(userRequest) ?? previous?.orientation;
      let layout: DocumentLayout = { ...previous?.layout };
      let title = previous?.title ?? 'Purchase orders - displayed results';
      let image = documentImage ?? previous?.image;
      if (needsDocumentModel(userRequest)) {
        const planned = await requestDocumentPlan({ tenantId, message: userRequest, format,
          columns: PO_DOCUMENT_COLUMNS, currentLayout: layout });
        if (!planned.success) throw new Error(planned.message);
        if (!planned.plan.edit) throw new Error('This request does not describe a document change. Tell FaroAI what to change in the report.');
        if (planned.plan.unsupported) throw new Error(`That document change is not available yet: ${planned.plan.unsupported}`);
        orientation = planned.plan.orientation ?? orientation;
        title = planned.plan.title ?? title;
        if (planned.plan.layout.hidden_columns && !planned.plan.layout.column_order) delete layout.column_order;
        layout = { ...layout, ...planned.plan.layout };
        if (planned.plan.remove_image) image = undefined;
        if (planned.plan.requires_image && !image) throw new Error('Attach a PNG or JPEG image before asking FaroAI to place it in the document.');
      }
      const result = await requestArtifact({ format, title, columns: PO_DOCUMENT_COLUMNS, rows, userRequest,
        orientation, layout, image, revisionOf: previous?.id });
      if (!result.success) throw new Error(result.message);
      const version = previous ? previous.version + 1 : 1;
      const snapshot: ArtifactSnapshot = { id: result.id, orders, format, title, orientation, layout, image, version };
      artifactSnapshots.current.set(result.id, snapshot);
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const status = await artifactStatus(result.id);
        if (status === 'completed') {
          const incomplete = orders.some((order) => order.line_count > order.lines.length);
          const orientationNote = orientation ? ` ${orientation[0].toUpperCase()}${orientation.slice(1)} layout.` : '';
          setMessages((current) => [...current, { role: 'assistant', text: `Version ${version} created from ${rows.length} displayed line items.${orientationNote} Only lines loaded in this conversation are included.${incomplete ? ' Some order lines were not loaded and are not included.' : ''} This link expires after 24 hours.`,
            artifactId: result.id, artifactFormat: format.toUpperCase(), artifactLabel: documentLinkLabel(format, orientation, version), baseSkillId: result.baseSkillId }]);
          setDocumentImage(null);
          return;
        }
        if (status === 'failed') throw new Error('The document could not be generated.');
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      setMessages((current) => [...current, { role: 'assistant', text: 'The document is still processing. Use this link again later; it expires after 24 hours.',
        artifactId: result.id, artifactFormat: format.toUpperCase(), artifactLabel: documentLinkLabel(format, orientation, version) }]);
      setDocumentImage(null);
    };
    if (lastArtifact && isDocumentRevisionHint(normalized) && (!documentFormat || !hasExportScope(normalized))) {
      setMessages(messagePrefix); setInput(''); setError(''); setBusy(true);
      try { await makeDocument(lastArtifact.orders, documentFormat ?? lastArtifact.format, normalized, lastArtifact); }
      catch (error) { setMessages((current) => [...current, { role: 'assistant', text: error instanceof Error ? error.message : 'Document revision failed.' }]); }
      finally { setBusy(false); }
      return;
    }
    if (documentFormat && displayedOrders?.length && hasExplicitDocumentExport(normalized)
        && !/\b(?:create|approve|receive|cancel)\s+(?:a\s+)?(?:po|purchase\s+order|inventory)\b|(?:อนุมัติ|รับสินค้า|ยกเลิก)/i.test(normalized)) {
      setMessages(messagePrefix); setInput(''); setError(''); setBusy(true);
      try { await makeDocument(visibleOrdersByMessage.current.get(latestPoMessageIndex) ?? displayedOrders, documentFormat, normalized); }
      catch (error) { setMessages((current) => [...current, { role: 'assistant', text: error instanceof Error ? error.message : 'Document creation failed.' }]); }
      finally { setBusy(false); }
      return;
    }
    if (previousOrders?.length && followUpFilter && isPoContextFollowUp(normalized)) {
      setMessages([...messagePrefix]);
      setInput(''); setError(''); setPending(null);
      const language = /[\u0E00-\u0E7F]/.test(normalized) ? 'th' : 'en';
      const filter = { ...followUpFilter, label: localizePoFilterLabel(followUpFilter, language) };
      const filteredOrders = applyPoLineFilter(previousOrders, filter);
      const matchedCount = filteredOrders.reduce((sum, order) => sum + order.line_count, 0);
      const answer = language === 'th'
        ? `พบ ${matchedCount} รายการที่ตรงกับตัวกรอง ${filter.label}`
        : `Found ${matchedCount} line items matching ${filter.label}.`;
      setMessages([...messagePrefix, { role: 'assistant', text: answer, purchaseOrders: filteredOrders, sourcePurchaseOrders: previousOrders, language, historyAfter: historyForRequest, baseSkillId: 'base.data-analysis' }]);
      return;
    }
    const responseLanguage = /[\u0E00-\u0E7F]/.test(normalized) ? 'th' : 'en';
    const analysisOrders = visibleOrdersByMessage.current.get(latestPoMessageIndex) ?? displayedOrders;
    const analysis = analysisOrders?.length ? parseProcurementAnalysisPrompt(normalized) : null;
    if (analysis && analysisOrders) {
      const incomplete = analysisOrders.some((order) => order.line_count > order.lines.length);
      const rowCount = analysisOrders.reduce((sum, order) => sum + order.lines.length, 0);
      if (rowCount > 500) {
        setMessages([...messagePrefix, { role: 'assistant', text: responseLanguage === 'th'
          ? 'วิเคราะห์ได้สูงสุด 500 บรรทัดต่อครั้ง กรุณากรองผลลัพธ์ให้แคบลงก่อน'
          : 'Analysis is limited to 500 loaded lines per request. Narrow the results first.', language: responseLanguage }]);
        return;
      }
      setMessages(messagePrefix); setInput(''); setError(''); setBusy(true);
      try {
        const result = await requestProcurementAnalysis({ ...analysis, language: responseLanguage,
          orders: analysisOrders.map((order) => ({ line_count: order.line_count,
            lines: order.lines.map(({ quantity, unit_price, line_total }) => ({ quantity, unit_price, line_total })) })) });
        if (!result.success) throw new Error(result.message);
        const note = incomplete ? (responseLanguage === 'th' ? ' ผลนี้คำนวณจากบรรทัดที่โหลดได้เท่านั้น' : ' This result uses only the lines that were loaded.') : '';
        setMessages((current) => [...current, { role: 'assistant', text: `${result.answer}${note}`,
          language: responseLanguage, historyAfter: historyForRequest, baseSkillId: result.baseSkillId }]);
      } catch (analysisError) {
        setMessages((current) => [...current, { role: 'assistant', text: analysisError instanceof Error ? analysisError.message : 'The data analysis skill could not complete this calculation.' }]);
      } finally { setBusy(false); }
      return;
    }
    setMessages([...messagePrefix]);
    setInput(''); setError(''); setBusy(true); setPending(null);
    setModelHistory(historyForRequest);
    try {
      const result = documentJobId && documentContextPending.current
        ? await requestDocumentProcurement<{
            answer: string; history: ModelMessage[]; pending_confirmation?: PendingConfirmation | null;
            purchase_orders?: PurchaseOrderDisplay[];
          }>({ tenantId, documentJobId, message: normalized, history: historyForRequest })
        : await api<{
        answer: string; history: ModelMessage[]; pending_confirmation?: PendingConfirmation | null;
        purchase_orders?: PurchaseOrderDisplay[];
      }>(tenantId, `/tenants/${tenantId}/procurement/assistant`, { message: normalized, history: historyForRequest });
      if (!result.success || !result.data) throw new Error(result.message ?? 'FaroAI could not complete the procurement request.');
      const nextPending = result.data.pending_confirmation ?? null;
      documentContextPending.current = Boolean(documentJobId && nextPending
        && ['create_supplier', 'create_location', 'create_voucher_type'].includes(nextPending.kind));
      setModelHistory(result.data.history ?? []);
      const returnedOrders = Array.isArray(result.data.purchase_orders) ? result.data.purchase_orders : [];
      // A successful GIS query with zero rows is a real empty result, not an
      // intent-matching problem. Keep it explicit instead of replacing it with
      // unrelated suggested prompts.
      const promptSuggestions: string[] = [];
      const purchaseOrders = returnedOrders.length
        ? returnedOrders
        : displayedOrders?.length && isPoContextFollowUp(normalized) ? displayedOrders : [];
      // Each fresh GIS result starts in the product-card view. The user can still
      // switch this result to a table with the view toggle.
      if (returnedOrders.length) setPurchaseOrderView('cards');
      setMessages((current) => [...current, {
        role: 'assistant', text: result.data!.answer, promptSuggestions, purchaseOrders,
        sourcePurchaseOrders: returnedOrders.length ? undefined : latestPoMessage?.sourcePurchaseOrders ?? displayedOrders,
        language: responseLanguage,
        historyAfter: result.data!.history ?? historyForRequest,
      }]);
      setPending(nextPending);
      if (documentFormat && hasExplicitDocumentExport(normalized) && returnedOrders.length && !result.data.pending_confirmation) {
        await makeDocument(returnedOrders, documentFormat, normalized);
      }
    } catch (requestError) {
      const messageText = requestError instanceof Error ? requestError.message : 'FaroAI could not complete the procurement request.';
      setError(messageText);
      setMessages((current) => [...current, { role: 'assistant', text: messageText }]);
    } finally { setBusy(false); }
  }

  async function confirm() {
    if (!tenantId || !pending || busy) return;
    setBusy(true); setError('');
    try {
      const result = await api<{
        answer?: string; kind?: string; outcome?: Record<string, unknown>;
        pending_confirmation?: PendingConfirmation;
      }>(tenantId, `/tenants/${tenantId}/procurement/confirm`, { draft_id: pending.draft_id });
      if (!result.success || !result.data) throw new Error(result.message ?? 'GIS did not confirm this operation. Check GIS before retrying.');
      setMessages((current) => [...current, { role: 'assistant', text: result.data!.answer ?? 'GIS confirmed the operation.' }]);
      setPending(result.data.pending_confirmation ?? null);
      if (documentJobId && ['create_supplier', 'create_location', 'create_voucher_type'].includes(pending.kind)) {
        documentContextPending.current = true;
        const continuation = await requestDocumentProcurement<{
          answer: string; history: ModelMessage[]; pending_confirmation?: PendingConfirmation | null;
          purchase_orders?: PurchaseOrderDisplay[];
        }>({ tenantId, documentJobId, message: initialPrompt, history: [] });
        if (!continuation.success || !continuation.data) {
          documentContextPending.current = false;
          const continuationError = continuation.message ?? 'GIS master was created, but FaroAI could not continue the PO review. Send the same document request again to resume.';
          setError(continuationError);
          setMessages((current) => [...current, { role: 'assistant', text: continuationError }]);
          setPending(null);
          return;
        }
        const continuationPending = continuation.data.pending_confirmation ?? null;
        documentContextPending.current = Boolean(continuationPending
          && ['create_supplier', 'create_location', 'create_voucher_type'].includes(continuationPending.kind));
        setModelHistory(continuation.data.history ?? []);
        const orders = Array.isArray(continuation.data.purchase_orders) ? continuation.data.purchase_orders : [];
        setMessages((current) => [...current, { role: 'assistant', text: continuation.data!.answer,
          purchaseOrders: orders, language: /[\u0E00-\u0E7F]/.test(initialPrompt) ? 'th' : 'en', historyAfter: continuation.data!.history ?? [] }]);
        setPending(continuationPending);
      }
    } catch (requestError) {
      const messageText = requestError instanceof Error ? requestError.message : 'GIS could not confirm this operation.';
      setError(messageText);
      setMessages((current) => [...current, { role: 'assistant', text: messageText }]);
      setPending(null);
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editingMessageIndex !== null) {
      const baseMessages = messages.slice(0, editingMessageIndex);
      const history = [...baseMessages].reverse().find((message) => message.role === 'assistant')?.historyAfter ?? [];
      setEditingMessageIndex(null);
      void send(input, true, { baseMessages, history });
      return;
    }
    void send(input);
  }

  function editPrompt(index: number) {
    const message = messages[index];
    if (busy || message?.role !== 'user') return;
    setInput(message.text);
    setEditingMessageIndex(index);
  }

  function cancelPromptEdit() {
    setEditingMessageIndex(null);
    setInput('');
  }

  const latestUserMessageIndex = messages.reduce((latest, message, index) => message.role === 'user' ? index : latest, -1);

  return <section className="catalog-results procurement-assistant" aria-label="GIS procurement and suppliers">
    <div className="procurement-heading">
      <div><p className="eyebrow">GIS PROCUREMENT</p><h2>Purchasing, inventory & suppliers</h2><p>Ask in Thai or English. FaroAI checks GIS data and pauses for review when an action needs approval.</p></div>
      <button className="secondary-button" type="button" onClick={onCancel} disabled={busy} aria-label="Close procurement assistant"><X size={16} /> Close</button>
    </div>
    {tenants.length > 1 && <label className="procurement-tenant">Tenant<select value={tenantId} onChange={(event) => setTenantId(event.target.value)} required disabled={busy || messages.length > (initialPrompt ? 1 : 0)}>
      <option value="">Choose tenant</option>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
    </select></label>}
    {!loaded && <p className="shopping-loading" role="status"><LoaderCircle className="spin" size={16} /> Connecting to the configured GIS workspace…</p>}
    {error && <p className="admin-alert" role="alert">{error}</p>}
    <div className="procurement-transcript" ref={scrollRef} aria-live="polite">
      {messages.map((message, index) => <article className={`procurement-message ${message.role}${message.purchaseOrders?.length ? ' has-po-results' : ''}`} key={`${index}-${message.role}`}>
        {message.role === 'user'
          ? <div className="procurement-user-heading"><strong>You</strong>
            {index === latestUserMessageIndex && <button className="procurement-edit-prompt" type="button" onClick={() => editPrompt(index)} disabled={busy} aria-label="Edit latest prompt"><Pencil size={12} /> Edit</button>}
          </div>
          : <strong>FaroAI</strong>}
        {message.role === 'assistant' && message.baseSkillId && <span className="procurement-skill-badge">{baseSkillLabel(message.baseSkillId, message.language ?? 'en')}</span>}
        {message.artifactId && <p><a href={`/api/artifacts/${message.artifactId}`} download>{message.artifactLabel ?? `Download ${message.artifactFormat}`}</a></p>}
        {message.role === 'assistant' && message.purchaseOrders?.length
          ? <>
            {message.text && message.text.length <= 240 && !/(?:\*\*|Item Name:|Unit Price:|Quantity:)/i.test(message.text)
              && <p className="procurement-po-answer">{message.text}</p>}
            <PurchaseOrderResults orders={message.purchaseOrders} language={message.language ?? 'en'} view={purchaseOrderView} onViewChange={setPurchaseOrderView}
              onDisplayedChange={(orders) => { visibleOrdersByMessage.current.set(index, orders); }} />
          </>
          : <><p>{editingMessageIndex === index ? 'Editing this prompt below.' : message.text}</p>
            {message.promptSuggestions && message.promptSuggestions.length > 0 && <section className="prompt-suggestions" aria-label="Suggested purchase-order prompts">
              <p>Did you mean?</p><div>{message.promptSuggestions.map((suggestion) => <button key={suggestion} type="button" disabled={busy}
                onClick={() => void send(suggestion)}>{suggestion}</button>)}</div>
            </section>}
          </>}
      </article>)}
      {busy && <p className="shopping-loading" role="status"><LoaderCircle className="spin" size={16} /> Checking GIS and preparing the next step…</p>}
      {pending && <div className="procurement-preview">
        <div><p className="eyebrow">GIS PREVIEW · {pending.kind === 'create_purchase_order' ? 'PO · PENDING APPROVAL' : pending.kind === 'receive_inventory' ? 'INVENTORY RECEIPT · PENDING APPROVAL' : pending.kind === 'create_voucher_type' ? 'PURCHASE ORDER VOUCHER' : pending.kind === 'create_supplier' ? 'NEW SUPPLIER' : pending.kind === 'create_location' ? 'NEW LOCATION' : 'ACTIVATE SUPPLIER'}</p>
          <p>{pending.kind === 'create_voucher_type'
            ? 'Review the GIS-verified voucher name, group, location, and numbering. Confirm to create this voucher type in GIS.'
            : pending.kind === 'create_supplier'
              ? 'Review the source-backed Supplier details. Confirm to create and activate this Supplier in GIS; it does not synchronize to ERP.'
              : pending.kind === 'create_location'
                ? 'Review the GIS-verified Store/Warehouse details and tax. Confirm to create it in GIS; GIS will add its default Vault zone and cash register.'
            : pending.kind === 'activate_supplier'
                ? 'Review the existing GIS supplier and its current status. Confirm to activate it.'
                : 'AI-generated prices, dates, quantities, and master selections are proposals. Review the GIS-verified details below; edit them by sending a correction, or confirm this exact operation to send it to GIS.'}</p></div>
        <pre>{JSON.stringify(stripIds(pending.preview), null, 2)}</pre>
        <button className="primary-button compact" type="button" onClick={() => void confirm()} disabled={busy}><Check size={15} /> {pending.kind === 'create_voucher_type' ? 'Confirm and create voucher' : pending.kind === 'create_supplier' ? 'Confirm and create Supplier' : pending.kind === 'create_location' ? 'Confirm and create Location' : pending.kind === 'activate_supplier' ? 'Confirm and activate supplier' : 'Confirm and send to GIS'}</button>
      </div>}
    </div>
    <form className="procurement-composer" onSubmit={submit}>
      <textarea ref={composerRef} value={input} onChange={(event) => setInput(event.target.value)} maxLength={1500} rows={2}
        placeholder="เช่น ค้นหา supplier Ham / Create a supplier for… / Create a PO for 5 rings, model ABC" disabled={busy || !tenantId} />
      <input ref={documentImageInputRef} className="sr-only" type="file" accept="image/png,image/jpeg" aria-label="Attach an image to the next document" onChange={(event) => { void selectDocumentImage(event.target.files?.[0]); event.target.value = ''; }} />
      <button className="secondary-button compact procurement-attach-image" type="button" onClick={() => documentImageInputRef.current?.click()} disabled={busy || !tenantId}><Paperclip size={14} /> Image</button>
      {documentImage && <span className="procurement-attached-image">{documentImage.name}<button type="button" onClick={() => setDocumentImage(null)} aria-label="Remove attached image"><X size={12} /></button></span>}
      {editingMessageIndex !== null && <button className="secondary-button compact procurement-cancel-edit" type="button" onClick={cancelPromptEdit} disabled={busy}>Cancel edit</button>}
      <button className="primary-button compact" type="submit" disabled={busy || !tenantId || !input.trim()} aria-label={editingMessageIndex !== null ? 'Save and resend edited prompt' : 'Send procurement request'}>
        {busy ? <LoaderCircle className="spin" size={15} /> : editingMessageIndex !== null ? <Check size={15} /> : <Send size={15} />} {editingMessageIndex !== null ? 'Save & resend' : 'Send'}
      </button>
    </form>
  </section>;
}
