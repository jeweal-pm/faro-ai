'use client';

import { FormEvent, useEffect, useRef, useState, useTransition } from 'react';
import { ArrowRight, Camera, ChevronDown, LoaderCircle, LogOut, Mic, Minus, Paperclip, Plus, Sparkles, X } from 'lucide-react';
import { askFaro, type DiscoveryResult } from './actions';
import { unwrapApi, type DocumentImportJob, type DocumentTypeCatalog } from './document-import/model';
import ProductCreation from './ProductCreation';
import ProcurementAssistant from './ProcurementAssistant';
import CustomerBirthdayAssistant from './CustomerBirthdayAssistant';
import DocumentPoCorrectionForm, { serializeDocumentPoCorrection, type DocumentPoCorrection } from './DocumentPoCorrectionForm';
import { isDocumentRequestHint } from './chat-intent-hints';
import { postAnswerFollowUps } from './post-answer-follow-ups';

type FilterState = {
  product_type?: string;
  metal?: string;
  metal_color?: string;
  metal_karat?: string;
  stone_type?: string;
  stone_shape?: string;
  price_min?: number;
  price_max?: number;
  price_currency?: string;
  selected_facets?: Record<string, string>;
};

type SpeechResultEvent = Event & { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

const facets = [
  { name: 'Who is it for?', values: ['Myself', 'Wife', 'Husband', 'Fiancée', 'Fiancé', 'Girlfriend', 'Boyfriend', 'Mother', 'Father', 'Daughter', 'Son', 'Friend', 'Client', 'Bride', 'Groom'] },
  { name: 'Occasion', values: ['Birthday', 'Anniversary', 'Engagement', 'Wedding', 'Graduation', 'Everyday'] },
  { name: 'Jewelry Type', values: ['Ring', 'Necklace', 'Earrings', 'Pendant', 'Bracelet'] },
  { name: 'Metal', values: ['Yellow gold', 'White gold', 'Rose gold', 'Platinum'] },
  { name: 'Gemstone', values: ['Diamond', 'Sapphire', 'Pearl', 'Emerald', 'Ruby'] },
  { name: 'Style', values: ['Classic', 'Minimal', 'Statement', 'Vintage', 'Modern'] },
  { name: 'Budget', values: ['Under $500', '$500–$1,500', '$1,500–$5,000', '$5,000+'] },
  { name: 'Theme', values: ['Nature', 'Heart', 'Floral', 'Geometric'] },
  { name: 'Color', values: ['Yellow', 'White', 'Rose', 'Black'] },
  { name: 'Size', values: ['Small', 'Medium', 'Large'] },
  { name: 'Wear/Lifestyle', values: ['Everyday', 'Formal', 'Work', 'Travel'] },
  { name: 'Avoid', values: ['Diamonds', 'Nickel', 'Large designs', 'Specific gemstone'] },
] as const;

const jewelryTypes: Record<string, string> = { Ring: 'ring', Necklace: 'necklace', Earrings: 'earring', Pendant: 'pendant', Bracelet: 'bracelet' };
const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
const DOCUMENT_ACTIVE = new Set(['queued', 'validating', 'processing']);
const salesReportNames: Record<string, string> = {
  sales_by_sku: 'Sales by SKU', sales_by_metal: 'Sales by Metal', sales_by_metal_and_stone: 'Sales by Metal & Stone',
  sales_by_stone: 'Sales by Stone', sales_by_size: 'Sales by Size', sales_by_collection: 'Sales by Collection',
  sales_by_style: 'Sales by Style', sales_by_salesperson: 'Sales by Salesperson', sales_by_item: 'Sales by Item',
  sales_by_stock_aging: 'Sales by Stock Aging',
};

function reportCell(value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function reportLabel(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function reportNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const normalized = value.replace(/[,\s]/g, '').replace(/^[^\d+\-.]*/, '').replace(/[^\d.\-].*$/, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function reportImageUrl(value: unknown): string | null {
  let candidate: unknown = value;
  if (Array.isArray(candidate)) candidate = candidate[0];
  if (candidate && typeof candidate === 'object') {
    const image = candidate as Record<string, unknown>;
    candidate = image.url ?? image.src ?? image.image_url ?? image.path;
  }
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try { return reportImageUrl(JSON.parse(trimmed)); } catch { return null; }
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch { return null; }
}

function SalesReportChart({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return null;
  const keys = Object.keys(rows[0]);
  const keyFor = (candidates: string[]) => candidates.map((candidate) => keys.find((key) => key.trim().toLowerCase().replaceAll(' ', '_') === candidate)).find(Boolean);
  const labelKey = keyFor(['sku', 'mother_sku', 'item_name', 'product_name', 'item', 'metal', 'stone', 'size', 'collection', 'style', 'salesperson']);
  const metricKey = keyFor(['sales', 'total_sales', 'sales_amount', 'quantity', 'total_quantity', 'amount', 'amount_from_overall_sales', 'stock_age']);
  if (!labelKey || !metricKey) return null;
  const points = rows.map((row) => ({ label: reportCell(row[labelKey]), value: reportNumber(row[metricKey]) }))
    .filter((point): point is { label: string; value: number } => point.value !== null)
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
  const max = Math.max(...points.map((point) => Math.max(0, point.value)), 0);
  if (points.length < 2 || max <= 0) return null;
  return <section className="sales-report-chart" aria-label={`${reportLabel(metricKey)} by ${reportLabel(labelKey)}`}>
    <div className="sales-report-chart-heading"><h3>{reportLabel(metricKey)} by {reportLabel(labelKey)}</h3><span>Top {points.length}</span></div>
    <ol>{points.map((point, index) => <li key={`${point.label}-${index}`}>
      <span className="sales-report-chart-label" title={point.label}>{point.label}</span>
      <span className="sales-report-chart-track" aria-hidden="true"><span style={{ width: `${Math.max(3, (point.value / max) * 100)}%` }} /></span>
      <strong>{reportCell(point.value)}</strong>
    </li>)}</ol>
  </section>;
}

function SalesReportCell({ column, value }: { column: string; value: unknown }) {
  const normalized = column.toLowerCase().replaceAll(' ', '_');
  if (normalized === 'main_images' || normalized === 'main_image') {
    const src = reportImageUrl(value);
    return src ? <img className="sales-report-thumbnail" src={src} alt="Product" loading="lazy" referrerPolicy="no-referrer" /> : <span>—</span>;
  }
  return <>{reportCell(value)}</>;
}

function outstandingDate(value: string) {
  return value.includes('T') ? value.slice(0, value.indexOf('T')) : value || '—';
}

function initialDocumentOcrText(job: DocumentImportJob) {
  if (typeof job.corrected_ocr_text === 'string') return job.corrected_ocr_text;
  return (job.pages ?? []).map((page) => `--- Page ${page.page_number} ---\n${page.ocr_text ?? page.blocks?.map((block) => block.text).join('\n') ?? ''}`)
    .join('\n\n').trim();
}

function isDocumentPoCreationRequest(value: string) {
  const prompt = value.trim();
  if (!prompt) return false;
  return /\b(?:add|attach|import|put|use|convert|turn|make|create|prepare|raise|draft)\b.{0,80}\b(?:this|the|attached)?\s*(?:document|file|pdf|quote|quotation|invoice)\b.{0,50}\b(?:to|into|for|as)\s+(?:a\s+)?(?:po|purchase\s+orders?)\b/i.test(prompt)
    || /\b(?:po|purchase\s+orders?)\b.{0,60}\b(?:from|using|based\s+on)\s+(?:this|the|attached)\s+(?:document|file|pdf|quote|quotation|invoice)\b/i.test(prompt)
    || /(?:เพิ่ม|แนบ|นำ|เอา|แปลง|ใช้|สร้าง|ทำ|เปิด|เตรียม).{0,60}(?:เอกสาร|ไฟล์|ใบเสนอราคา|ใบแจ้งหนี้).{0,50}(?:เข้า|เป็น|ทำ|สร้าง|สำหรับ).{0,30}(?:\bpo\b|purchase\s*order|ใบสั่งซื้อ)|(?:\bpo\b|purchase\s*order|ใบสั่งซื้อ).{0,60}(?:จาก|ตาม|โดยใช้).{0,50}(?:เอกสาร|ไฟล์|ใบเสนอราคา|ใบแจ้งหนี้)/i.test(prompt);
}

function tenantCsrfToken() {
  const entry = document.cookie.split('; ').find((part) => part.startsWith('faroai_tenant_csrf=') || part.startsWith('__Host-faroai_tenant_csrf='));
  if (!entry) return '';
  try { return decodeURIComponent(entry.split('=').slice(1).join('=')); } catch { return ''; }
}

async function documentResponse<T>(response: Response) {
  let body: unknown;
  try { body = await response.json(); } catch { throw new Error('The document service returned an unreadable response.'); }
  const result = unwrapApi<T>(body);
  if (!response.ok || !result.data) throw new Error(result.message ?? 'The document request could not be completed.');
  return result.data;
}

function buildReadyPrompt(selected: Record<string, string>, originalQuery = '') {
  const recipientNames: Record<string, string> = {
    Myself: 'myself', Wife: 'my wife', Husband: 'my husband', Fiancée: 'my fiancée', Fiancé: 'my fiancé',
    Girlfriend: 'my girlfriend', Boyfriend: 'my boyfriend', Mother: 'my mother', Father: 'my father',
    Daughter: 'my daughter', Son: 'my son', Friend: 'my friend', Client: 'my client', Bride: 'the bride', Groom: 'the groom',
  };
  const recipient = selected['Who is it for?'] ? recipientNames[selected['Who is it for?']] ?? selected['Who is it for?'].toLowerCase() : '';
  const jewelryType = selected['Jewelry Type']?.toLowerCase();
  const article = jewelryType && !['earrings'].includes(jewelryType) ? (/^[aeiou]/.test(jewelryType) ? 'an ' : 'a ') : '';
  const occasionText: Record<string, string> = {
    Birthday: 'for a birthday', Anniversary: 'for an anniversary', Engagement: 'for an engagement',
    Wedding: 'for a wedding', Graduation: 'for a graduation', Everyday: 'for everyday wear',
  };
  const budgetText: Record<string, string> = {
    'Under $500': 'under $500', '$500–$1,500': 'with a budget between $500 and $1,500',
    '$1,500–$5,000': 'with a budget between $1,500 and $5,000', '$5,000+': 'with a budget of at least $5,000',
  };
  const clauses = [
    requestWithType(selected['Jewelry Type'], originalQuery, jewelryType, article),
    selected.Occasion && occasionText[selected.Occasion],
    selected.Style && `in a ${selected.Style.toLowerCase()} style`,
    selected.Metal && `in ${selected.Metal}`,
    selected.Gemstone && `with ${selected.Gemstone.toLowerCase()}`,
    selected.Theme && `with a ${selected.Theme.toLowerCase()} design`,
    selected.Color && `in ${selected.Color.toLowerCase()} tones`,
    selected.Size && `in a ${selected.Size.toLowerCase()} size`,
    selected['Wear/Lifestyle'] && `suitable for ${selected['Wear/Lifestyle'].toLowerCase()} wear`,
    selected.Budget && budgetText[selected.Budget],
  ].filter(Boolean);
  const avoid = selected.Avoid ? `, avoiding ${selected.Avoid.toLowerCase()}` : '';
  const request = originalQuery.trim();
  const intro = request ? `Find jewelry matching “${request}”` : `Find ${jewelryType ? `${article}${jewelryType}` : 'jewelry'}`;
  const recipientText = recipient ? ` for ${recipient}` : '';
  return `${intro}${recipientText}${clauses.length ? ` ${clauses[0]}${clauses.length > 1 ? `, ${clauses.slice(1).join(', ')}` : ''}` : ''}${avoid}.`.slice(0, 500);
}

function requestWithType(selectedType: string | undefined, originalQuery: string, jewelryType: string | undefined, article: string) {
  return selectedType && originalQuery.trim() ? `specifically ${article}${jewelryType}` : undefined;
}

function isInStock(availability?: string | null) {
  return ['available', 'in stock', 'instock', 'true', '1'].includes((availability ?? '').trim().toLowerCase());
}

function money(price: number | null | undefined, currency: string | null | undefined) {
  if (price === null || price === undefined || !currency) return null;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(price);
  } catch {
    return `${currency} ${price}`;
  }
}

function productSizeChoices(productType?: string | null) {
  const type = (productType ?? '').toLowerCase();
  if (type.includes('ring')) return ['50', '52', '54', '56', '58', '60'];
  if (type.includes('necklace') || type.includes('chain')) return ['40 cm', '45 cm', '50 cm', '55 cm'];
  if (type.includes('bracelet')) return ['16 cm', '18 cm', '20 cm'];
  return ['One size'];
}

function ProductImage({ src, productName, className }: { src?: string | null; productName: string; className: string }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const fallback = !src || failedSource === src;
  return <img
    className={`${className}${fallback ? ' is-placeholder' : ''}`}
    src={fallback ? '/images/product-image-placeholder.webp' : src}
    alt={fallback ? `Image unavailable for ${productName}` : `${productName} product`}
    loading="lazy"
    referrerPolicy={fallback ? undefined : 'no-referrer'}
    onError={fallback ? undefined : () => setFailedSource(src)}
  />;
}

export default function DiscoveryPage({ trainingOptions = { local: false, shared: false } }: { trainingOptions?: { local: boolean; shared: boolean } }) {
  const [tenantSession, setTenantSession] = useState<{ email: string; tenant: { id: string; name: string } } | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [query, setQuery] = useState('');
  const [promptSuggestions, setPromptSuggestions] = useState<Array<{ id: string; module: string; prompt: string }>>([]);
  const [promptSuggestionBusy, setPromptSuggestionBusy] = useState<string | null>(null);
  const [debugPromptMode, setDebugPromptMode] = useState(false);
  const [debugPromptPanelOpen, setDebugPromptPanelOpen] = useState(false);
  const [debugPromptFilter, setDebugPromptFilter] = useState('');
  const [debugPromptPage, setDebugPromptPage] = useState(0);
  const [debugPromptLoading, setDebugPromptLoading] = useState(false);
  const [debugPrompts, setDebugPrompts] = useState<Array<{ id: string; module: string; prompt: string }>>([]);
  const [consented, setConsented] = useState(false);
  const [knowledgeImprovementConsented, setKnowledgeImprovementConsented] = useState(false);
  const [trainingLocalConsented, setTrainingLocalConsented] = useState(false);
  const [trainingSharedConsented, setTrainingSharedConsented] = useState(false);
  const [activeFacet, setActiveFacet] = useState<string>(facets[0].name);
  const [selectedFacets, setSelectedFacets] = useState<Record<string, string>>({});
  const [filters, setFilters] = useState<FilterState>({});
  const [answer, setAnswer] = useState<DiscoveryResult | null>(null);
  const [error, setError] = useState('');
  const [productPrompt, setProductPrompt] = useState<string | null>(null);
  const [procurementPrompt, setProcurementPrompt] = useState<string | null>(null);
  const [customerBirthdayPrompt, setCustomerBirthdayPrompt] = useState<string | null>(null);
  const [procurementDocumentJobId, setProcurementDocumentJobId] = useState<string | null>(null);
  const [procurementRunId, setProcurementRunId] = useState(0);
  const [voiceMessage, setVoiceMessage] = useState('');
  const [listening, setListening] = useState(false);
  const [pending, startTransition] = useTransition();
  const [guideOpen, setGuideOpen] = useState(true);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [activeProduct, setActiveProduct] = useState<DiscoveryResult['products'][number] | null>(null);
  const [referenceImage, setReferenceImage] = useState<{ base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; name: string } | null>(null);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentJob, setDocumentJob] = useState<DocumentImportJob | null>(null);
  const [documentOcrDraft, setDocumentOcrDraft] = useState('');
  const [documentCorrectionBusy, setDocumentCorrectionBusy] = useState(false);
  const [documentRetention, setDocumentRetention] = useState<DocumentTypeCatalog['retention'] | null>(null);
  const [documentPolicyBusy, setDocumentPolicyBusy] = useState(false);
  const [documentBusy, setDocumentBusy] = useState(false);
  const [documentError, setDocumentError] = useState('');
  const [documentPrompt, setDocumentPrompt] = useState('');
  const [drawerOptions, setDrawerOptions] = useState({ metal: 'White gold', gemstone: 'Diamond', size: '52' });
  const inputRef = useRef<HTMLInputElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const generatedFacetPromptRef = useRef('');
  const promptBeforeFacetsRef = useRef('');
  const documentProcurementStartedRef = useRef<string | null>(null);
  const filteredDebugPrompts = debugPrompts.filter((item) => `${item.prompt} ${item.module}`.toLowerCase().includes(debugPromptFilter.trim().toLowerCase()));
  const debugPromptPageCount = Math.max(1, Math.ceil(filteredDebugPrompts.length / 40));
  const visibleDebugPrompts = filteredDebugPrompts.slice(Math.min(debugPromptPage, debugPromptPageCount - 1) * 40, Math.min(debugPromptPage, debugPromptPageCount - 1) * 40 + 40);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debug') !== 'true') return;
    let active = true;
    setDebugPromptMode(true);
    setDebugPromptPanelOpen(true);
    setDebugPromptLoading(true);
    void import('./debug-prompt-catalog').then(({ debugPromptCatalog }) => {
      if (active) setDebugPrompts(debugPromptCatalog);
    }).catch(() => {
      if (active) setDebugPrompts([]);
    }).finally(() => {
      if (active) setDebugPromptLoading(false);
    });
    return () => { active = false; };
  }, []);

  function fillDebugPrompt(prompt: string) {
    setQuery(prompt);
    setAnswer(null);
    setError('');
    setProductPrompt(null);
    setProcurementPrompt(null);
    setCustomerBirthdayPrompt(null);
    if (documentFile) setConsented(false);
    inputRef.current?.focus();
  }

  async function loadTenantSession() {
    setSessionLoading(true);
    try {
      const response = await fetch('/api/tenant/auth/session', { credentials: 'same-origin', cache: 'no-store' });
      const result = await response.json();
      setTenantSession(response.ok && result?.success ? result.data : null);
    } catch { setTenantSession(null); }
    finally { setSessionLoading(false); }
  }
  useEffect(() => { void loadTenantSession(); }, []);

  useEffect(() => {
    const searchText = query.trim();
    if (!tenantSession || searchText.length < 2 || documentFile || documentJob) {
      setPromptSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch(`/api/tenant/prompt-suggestions?q=${encodeURIComponent(searchText)}`, {
        credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      }).then(async (response) => {
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || body?.success !== true || !Array.isArray(body?.data?.items)) {
          setPromptSuggestions([]);
          return;
        }
        setPromptSuggestions(body.data.items.filter((item: unknown): item is { id: string; module: string; prompt: string } =>
          typeof item === 'object' && item !== null && typeof (item as { id?: unknown }).id === 'string'
          && typeof (item as { module?: unknown }).module === 'string' && typeof (item as { prompt?: unknown }).prompt === 'string'));
      }).catch(() => { if (!controller.signal.aborted) setPromptSuggestions([]); });
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, tenantSession, documentFile, documentJob]);

  async function dismissPromptSuggestion(id: string) {
    if (!tenantSession || promptSuggestionBusy) return;
    setPromptSuggestionBusy(id);
    try {
      const csrfNames = ['__Host-faroai_tenant_csrf=', 'faroai_tenant_csrf='];
      const csrf = document.cookie.split('; ').find((part) => csrfNames.some((name) => part.startsWith(name)))?.split('=').slice(1).join('=');
      const response = await fetch(`/api/tenant/prompt-suggestions/${encodeURIComponent(id)}`, {
        method: 'DELETE', credentials: 'same-origin', cache: 'no-store',
        headers: { ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}) },
      });
      if (response.ok) setPromptSuggestions((items) => items.filter((item) => item.id !== id));
    } catch { /* Keep the suggestion visible when the tenant setting cannot be saved. */ }
    finally { setPromptSuggestionBusy(null); }
  }

  useEffect(() => {
    if (!documentJob?.id || !DOCUMENT_ACTIVE.has(documentJob.status)) return;
    const controller = new AbortController();
    let timeout = 0;
    const poll = () => { timeout = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/document-imports/${encodeURIComponent(documentJob.id)}`, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        const current = await documentResponse<DocumentImportJob>(response);
        setDocumentJob(current);
        if (DOCUMENT_ACTIVE.has(current.status) && !controller.signal.aborted) poll();
      } catch {
        if (!controller.signal.aborted) poll();
      }
    }, 2000); };
    poll();
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [documentJob?.id, documentJob?.status]);

  useEffect(() => {
    if (documentJob?.status === 'needs_review') setDocumentOcrDraft(initialDocumentOcrText(documentJob));
  }, [documentJob?.id, documentJob?.status, documentJob?.correction_version, documentJob?.corrected_ocr_text]);

  useEffect(() => {
    if (!documentJob || documentJob.status !== 'needs_review' || documentJob.model_processing_consented !== true
      || !isDocumentPoCreationRequest(documentPrompt) || documentProcurementStartedRef.current === documentJob.id) return;
    documentProcurementStartedRef.current = documentJob.id;
    setProcurementDocumentJobId(documentJob.id);
    setProcurementPrompt(documentPrompt.trim());
  }, [documentJob?.id, documentJob?.status, documentJob?.model_processing_consented, documentPrompt]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSessionBusy(true); setLoginError('');
    try {
      const response = await fetch('/api/tenant/auth/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }) });
      const result = await response.json();
      if (!response.ok || !result?.success || !result.data?.tenant?.id) { setLoginError(result?.message ?? 'Sign in failed.'); return; }
      setTenantSession(result.data); setLoginPassword('');
    } catch { setLoginError('Tenant sign-in is temporarily unavailable.'); }
    finally { setSessionBusy(false); }
  }

  async function signOut() {
    setSessionBusy(true); setLoginError('');
    try {
      const csrf = document.cookie.split('; ').find((part) => part.startsWith('faroai_tenant_csrf=') || part.startsWith('__Host-faroai_tenant_csrf='))?.split('=').slice(1).join('=');
      const response = await fetch('/api/tenant/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}) }, body: '{}' });
      if (!response.ok) { setLoginError('Sign out failed.'); return; }
      setTenantSession(null); setAnswer(null); setProductPrompt(null); setProcurementPrompt(null); setConsented(false);
    } catch { setLoginError('Sign out failed.'); }
    finally { setSessionBusy(false); }
  }

  function selectReferenceImage(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 1_500_000) {
      setError('Choose a JPEG, PNG, or WebP image smaller than 1.5 MB.');
      if (imageInputRef.current) imageInputRef.current.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.split(',', 2)[1] ?? '';
      if (!base64) { setError('The image could not be read. Try another file.'); return; }
      setReferenceImage({ base64, mediaType: file.type as 'image/jpeg' | 'image/png' | 'image/webp', name: file.name });
      setError('');
    };
    reader.onerror = () => setError('The image could not be read. Try another file.');
    reader.readAsDataURL(file);
  }

  async function selectDocument(file?: File) {
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const supported = (extension === 'pdf' && (!file.type || file.type === 'application/pdf'))
      || (extension === 'png' && (!file.type || file.type === 'image/png'))
      || (['jpg', 'jpeg'].includes(extension) && (!file.type || file.type === 'image/jpeg'));
    if (!supported || file.size <= 0 || file.size > MAX_DOCUMENT_BYTES) {
      setDocumentFile(null);
      setDocumentError('Choose a PDF, PNG, or JPEG document smaller than 20 MiB.');
      if (documentInputRef.current) documentInputRef.current.value = '';
      return;
    }
    setReferenceImage(null);
    setProcurementDocumentJobId(null); setProcurementPrompt(null);
    documentProcurementStartedRef.current = null;
    setAnswer(null); setProductPrompt(null);
    setDocumentError(''); setDocumentJob(null); setDocumentPrompt(''); setDocumentRetention(null); setDocumentFile(file); setDocumentPolicyBusy(true);
    // AI consent is per document and per prompt; never carry it over from a prior request.
    setConsented(false);
    try {
      const response = await fetch('/api/document-imports/types', { credentials: 'same-origin', cache: 'no-store' });
      const catalog = await documentResponse<DocumentTypeCatalog>(response);
      if (!catalog.retention || !Number.isFinite(catalog.retention.source_hours) || !Number.isFinite(catalog.retention.review_days)) {
        throw new Error('The retention policy is unavailable. This file cannot be sent yet.');
      }
      setDocumentRetention(catalog.retention);
    } catch (cause) {
      setDocumentError(cause instanceof Error ? cause.message : 'The document service is unavailable.');
      setDocumentFile(null);
      if (documentInputRef.current) documentInputRef.current.value = '';
    } finally {
      setDocumentPolicyBusy(false);
    }
  }

  async function sendDocument() {
    if (!documentFile || !documentRetention || documentBusy) return;
    const prompt = query.trim();
    const createPoFromDocument = isDocumentPoCreationRequest(prompt);
    if (createPoFromDocument && !consented) {
      setDocumentError('Allow AI processing of the extracted document text before asking FaroAI to prepare a PO.');
      return;
    }
    setDocumentBusy(true); setDocumentError('');
    const form = new FormData();
    form.set('file', documentFile, documentFile.name);
    try {
      const response = await fetch('/api/document-imports', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form,
        headers: {
          'x-csrf-token': tenantCsrfToken(),
          'x-faroai-document-import-consent': 'true',
          ...(createPoFromDocument && consented ? { 'x-faroai-document-model-consent': 'true' } : {}),
        },
      });
      const job = await documentResponse<DocumentImportJob>(response);
      setDocumentPrompt(prompt);
      setDocumentJob(job); setDocumentOcrDraft(initialDocumentOcrText(job)); setDocumentFile(null); setQuery(''); setAnswer(null); setError('');
      if (documentInputRef.current) documentInputRef.current.value = '';
    } catch (cause) {
      setDocumentError(cause instanceof Error ? cause.message : 'The document could not be sent.');
    } finally { setDocumentBusy(false); }
  }

  async function saveDocumentOcrCorrection(text = documentOcrDraft) {
    if (!documentJob || documentJob.status !== 'needs_review') throw new Error('Wait until OCR review is ready before saving corrections.');
    const corrected = text.trim();
    if (!corrected) throw new Error('The corrected document text cannot be empty.');
    if (corrected === (documentJob.corrected_ocr_text ?? initialDocumentOcrText(documentJob))) return documentJob;
    const response = await fetch(`/api/document-imports/${encodeURIComponent(documentJob.id)}/draft`, {
      method: 'PATCH', credentials: 'same-origin', cache: 'no-store',
      headers: { 'content-type': 'application/json', 'x-csrf-token': tenantCsrfToken() },
      body: JSON.stringify({ expected_correction_version: documentJob.correction_version ?? 0, ocr_text_correction: corrected }),
    });
    const saved = await documentResponse<{ id: string; status: string; corrected_ocr_text: string | null; correction_version: number }>(response);
    const nextJob = { ...documentJob, corrected_ocr_text: saved.corrected_ocr_text, correction_version: saved.correction_version };
    setDocumentJob(nextJob);
    return nextJob;
  }

  async function saveDocumentCorrectionOnly() {
    if (documentCorrectionBusy) return;
    setDocumentCorrectionBusy(true); setDocumentError('');
    try { await saveDocumentOcrCorrection(); }
    catch (cause) { setDocumentError(cause instanceof Error ? cause.message : 'OCR corrections could not be saved.'); }
    finally { setDocumentCorrectionBusy(false); }
  }

  async function retryDocumentPoWithCorrections() {
    if (!documentJob || documentCorrectionBusy) return;
    if (!documentJob.model_processing_consented || !isDocumentPoCreationRequest(documentPrompt)) {
      setDocumentError('Attach the document with a PO request and allow AI processing before continuing.');
      return;
    }
    setDocumentCorrectionBusy(true); setDocumentError('');
    try {
      await saveDocumentOcrCorrection();
      documentProcurementStartedRef.current = documentJob.id;
      setProcurementRunId((value) => value + 1);
      setProcurementDocumentJobId(documentJob.id);
      setProcurementPrompt(documentPrompt.trim());
    } catch (cause) { setDocumentError(cause instanceof Error ? cause.message : 'The corrected document could not continue to PO review.'); }
    finally { setDocumentCorrectionBusy(false); }
  }

  async function retryDocumentPoWithStructuredCorrections(correction: DocumentPoCorrection) {
    if (!documentJob || documentCorrectionBusy || !procurementPrompt) return;
    if (!documentJob.model_processing_consented || !isDocumentPoCreationRequest(documentPrompt)) {
      setDocumentError('Attach the document with a PO request and allow AI processing before continuing.');
      return;
    }
    const marker = '--- USER-VERIFIED PO MAPPING (entered by tenant user) ---';
    const endMarker = '--- END USER-VERIFIED PO MAPPING ---';
    const start = documentOcrDraft.indexOf(marker);
    const end = start >= 0 ? documentOcrDraft.indexOf(endMarker, start + marker.length) : -1;
    const original = start >= 0 && end >= 0
      ? `${documentOcrDraft.slice(0, start)}\n${documentOcrDraft.slice(end + endMarker.length)}`.trim()
      : documentOcrDraft.trim();
    const updated = `${original}\n\n${serializeDocumentPoCorrection(correction)}`.trim();
    setDocumentCorrectionBusy(true); setDocumentError('');
    try {
      await saveDocumentOcrCorrection(updated);
      setDocumentOcrDraft(updated);
      documentProcurementStartedRef.current = documentJob.id;
      setProcurementRunId((value) => value + 1);
      setProcurementDocumentJobId(documentJob.id);
      setProcurementPrompt(documentPrompt.trim());
    } catch (cause) { setDocumentError(cause instanceof Error ? cause.message : 'The corrected PO details could not be saved and resubmitted.'); }
    finally { setDocumentCorrectionBusy(false); }
  }

  async function deleteDocument() {
    if (!documentJob || documentBusy) return;
    setDocumentBusy(true); setDocumentError('');
    try {
      const response = await fetch(`/api/document-imports/${encodeURIComponent(documentJob.id)}`, {
        method: 'DELETE', credentials: 'same-origin', cache: 'no-store', headers: { 'x-csrf-token': tenantCsrfToken() },
      });
      await documentResponse(response);
      setDocumentJob(null); setDocumentPrompt(''); setDocumentOcrDraft('');
      setProcurementDocumentJobId(null); setProcurementPrompt(null);
      documentProcurementStartedRef.current = null;
    } catch (cause) { setDocumentError(cause instanceof Error ? cause.message : 'The document could not be deleted.'); }
    finally { setDocumentBusy(false); }
  }

  function applyFacet(facet: string, value: string) {
    const nextValue = selectedFacets[facet] === value ? undefined : value;
    const nextSelectedFacets = { ...selectedFacets };
    if (nextValue) nextSelectedFacets[facet] = nextValue;
    else delete nextSelectedFacets[facet];
    setSelectedFacets(nextSelectedFacets);
    const promptBase = query === generatedFacetPromptRef.current ? promptBeforeFacetsRef.current : query.trim();
    promptBeforeFacetsRef.current = promptBase;
    if (Object.keys(nextSelectedFacets).length > 0) {
      const readyPrompt = buildReadyPrompt(nextSelectedFacets, promptBase);
      generatedFacetPromptRef.current = readyPrompt;
      setQuery(readyPrompt);
    } else {
      generatedFacetPromptRef.current = '';
      promptBeforeFacetsRef.current = '';
      setQuery(promptBase);
    }
    setFilters((current) => {
      const next = { ...current };
      const setOrDelete = (key: 'product_type' | 'metal' | 'metal_color' | 'stone_type', selected: string | undefined) => {
        if (selected) next[key] = selected;
        else delete next[key];
      };
      if (facet === 'Jewelry Type') setOrDelete('product_type', nextValue ? jewelryTypes[nextValue] : undefined);
      if (facet === 'Metal') setOrDelete('metal', nextValue?.toLowerCase());
      if (facet === 'Color') setOrDelete('metal_color', nextValue?.toLowerCase());
      if (facet === 'Gemstone') setOrDelete('stone_type', nextValue?.toLowerCase());
      if (facet === 'Budget') {
        delete next.price_min;
        delete next.price_max;
        delete next.price_currency;
        const ranges: Record<string, { min?: number; max?: number }> = {
          'Under $500': { max: 500 },
          '$500–$1,500': { min: 500, max: 1500 },
          '$1,500–$5,000': { min: 1500, max: 5000 },
          '$5,000+': { min: 5000 },
        };
        const range = nextValue ? ranges[nextValue] : undefined;
        if (range?.min !== undefined) next.price_min = range.min;
        if (range?.max !== undefined) next.price_max = range.max;
        if (range) next.price_currency = 'USD';
      }
      return next;
    });
    setAnswer(null);
    setError('');
  }

  function clearFacets() {
    setSelectedFacets({});
    setFilters({});
    if (query === generatedFacetPromptRef.current) setQuery(promptBeforeFacetsRef.current);
    generatedFacetPromptRef.current = '';
    promptBeforeFacetsRef.current = '';
    setAnswer(null);
    setError('');
  }

  function startVoice() {
    const speech = window as SpeechWindow;
    const Recognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceMessage('Voice search is not supported in this browser.');
      return;
    }
    setVoiceMessage('');
    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.onresult = (event) => setQuery(event.results[0]?.[0]?.transcript ?? '');
    recognition.onerror = () => setVoiceMessage('Microphone access was not available.');
    recognition.onend = () => setListening(false);
    setListening(true);
    try { recognition.start(); } catch { setListening(false); setVoiceMessage('Voice search could not start.'); }
  }

  function search(promptOverride?: string) {
    if (documentFile) { void sendDocument(); return; }
    const submittedQuery = (promptOverride ?? query).trim();
    // Customer birthday questions must leave the product-discovery path before
    // any jewelry or procurement fallback can retain/show catalog results.
    if (isCustomerBirthdayPrompt(submittedQuery)) {
      setError('');
      setAnswer(null);
      setProductPrompt(null);
      setProcurementPrompt(null);
      setQuery(submittedQuery);
      setCustomerBirthdayPrompt(submittedQuery);
      return;
    }
    if (isProcurementPrompt(submittedQuery) && !isPoOutstandingPrompt(submittedQuery)) {
      setError('');
      setAnswer(null);
      setProductPrompt(null);
      setCustomerBirthdayPrompt(null);
      setQuery(submittedQuery);
      setProcurementPrompt(submittedQuery);
      return;
    }
    if (isProductCreationPrompt(submittedQuery)) {
      setError('');
      setAnswer(null);
      setProcurementPrompt(null);
      setCustomerBirthdayPrompt(null);
      setQuery(submittedQuery);
      setProductPrompt(submittedQuery);
      return;
    }
    setProcurementPrompt(null);
    setProductPrompt(null);
    setCustomerBirthdayPrompt(null);
    if (!consented) {
      setError('Please accept the AI chat notice below to continue.');
      return;
    }
    if (!submittedQuery) {
      inputRef.current?.focus();
      return;
    }
    const message = submittedQuery;
    setQuery(message);
    const discoveryQuery = submittedQuery === generatedFacetPromptRef.current
      ? promptBeforeFacetsRef.current.trim()
      : message;
    setError('');
    setAnswer(null);
    startTransition(async () => {
      const result = await askFaro({ message, consented, knowledgeImprovementConsented, trainingLocalConsented, trainingSharedConsented,
        state: { ...filters, selected_facets: selectedFacets, discovery_query: discoveryQuery },
        image: referenceImage ? { base64: referenceImage.base64, mediaType: referenceImage.mediaType } : undefined });
      if (result.ok) setAnswer(result.data);
      else setError(result.message);
    });
  }

  function isProductCreationPrompt(value: string) {
    const prompt = value.trim();
    if (/(?:เพิ่ม|สร้าง)\s*(?:สินค้า|product)/i.test(prompt)) return true;
    const hasCreateVerb = /\b(?:add|create|generate|make)\b/i.test(prompt);
    const hasProductSubject = /\b(?:products?|jewelry|rings?|necklaces?|bracelets?|earrings?|pendants?)\b/i.test(prompt);
    const hasExplicitCreationContext = /\b(?:products?|catalog|product list)\b/i.test(prompt) || /\b\d{1,2}\b/.test(prompt);
    return hasCreateVerb && hasProductSubject && hasExplicitCreationContext;
  }

  function isPoOutstandingPrompt(value: string) {
    const prompt = value.trim();
    const entity = "[\\w&'-]+(?:\\s+[\\w&'-]+){0,2}";
    const po = '(?:po|pos|purchase[-\\s]+orders?)';
    const outstanding = '(?:out\\s+stand(?:ing)?|outstanding|unreceived|not\\s+received)';
    return !/\b(?:approve|create|add|delete|remove|cancel|receive|update|edit)\b|อนุมัติ|สร้าง|เพิ่ม|ลบ|ยกเลิก|รับสินค้า/i.test(prompt)
      && new RegExp(`^(?:${po}\\s+${outstanding}|${outstanding}\\s+${po}|${entity}\\s+${po}\\s+${outstanding}|${outstanding}\\s+${entity}\\s+${po})$`, 'i').test(prompt);
  }

  function isCustomerBirthdayPrompt(value: string) {
    const prompt = value.trim();
    const birthdayCue = /\bbirthdays?\b|\bbirth\s*date\b|\bdate\s+of\s+birth\b|\bborn\b|\bhow\s+old\b|\bage\b|วันเกิด|เกิดวันที่|เกิดเดือน|อายุ/i.test(prompt);
    if (!birthdayCue) return false;
    const compactBirthday = /^(?:(?:customer\s+)?birthdays?|upcoming\s+birthdays?|birthdays?\s+(?:upcoming|coming\s+up)|birthdays?\s+(?:from\s+)?this\s+month\s+(?:onward|onwards|and\s+up)|วันเกิด(?:ลูกค้า)?|วันเกิด(?:ลูกค้า)?ที่กำลังจะมาถึง)$/i.test(prompt)
      || /^(?:birthday|birthdays|born)\s+(?:today|tomorrow|yesterday|january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)(?:\s+\d{1,4})?$/i.test(prompt)
      || /^[\w'-]+(?:\s+[\w'-]+){0,2}\s+birthday$/i.test(prompt)
      || /^birthday\s+[A-Za-z][\w'-]*(?:\s+[A-Za-z][\w'-]*){0,2}$/i.test(prompt);
    const explicitCustomer = /\bcustomers?\b|\bclient\b|\bwho\b|\bwhose\b|\banyone\b|\bpeople\b|ลูกค้า|ใคร/i.test(prompt);
    const namedPerson = /\bhow\s+old\s+is\s+.+/i.test(prompt)
      || /\b(?:give|show|find|when|what)\b.+(?:['’]s\s+)?(?:birthdays?|birth\s*date|date\s+of\s+birth|age)\b/i.test(prompt)
      || /\b(?:birthday|birth\s*date|date\s+of\s+birth|age)\s+(?:of|for)\s+\S+/i.test(prompt)
      || /\b\S+\s+birthdays?\s*(?:please)?[?.!]*$/i.test(prompt)
      || /\bwhat\s+year\s+(?:was\s+)?\S.+\s+born\b|\bcan\s+you\s+tell\s+me\s+when\s+.+\s+was\s+born\b/i.test(prompt)
      || /วันเกิดของ|อายุของ/i.test(prompt);
    const productGift = /\b(?:gift|jewelry|jewellery|ring|necklace|earrings?|bracelet|pendant)\b/i.test(prompt)
      && !explicitCustomer;
    return !productGift && (compactBirthday || explicitCustomer || namedPerson);
  }

  function isProcurementPrompt(value: string) {
    const prompt = value.trim();
    const hasPurchaseOrder = /\bpo(?:s)?\b(?:\s*[-#]?\s*\d+)?|\bpurchase[-\s]+orders?\b|ใบสั่งซื้อ/i.test(prompt);
    const hasInventory = /\binventory\b|\bstock\b|\binbound\b|\breceipt\b|รับสินค้า|รับของเข้า|ใบรับสินค้า/i.test(prompt);
    const hasSupplier = /\bsuppliers?\b|\bvendors?\b|ผู้ขาย/i.test(prompt);
    const hasAction = /\b(?:create|add|register|activate|enable|make|new|check|search|find|show|list|display|view|get|receive|approve|inspect|export|download|generate|save|provide|prepare|give)\b|สร้าง|เพิ่ม|ลงทะเบียน|เปิดใช้งาน|เปิด|ทำ|เช็ก|ตรวจ|ค้นหา|แสดงรายชื่อ|รับ|อนุมัติ|ส่งออก|ดาวน์โหลด/i.test(prompt);
    const shortPoMutation = /\b(?:approve|create|add|delete|remove|cancel|receive|activate|update|edit|submit)\b|อนุมัติ|สร้าง|เพิ่ม|ลบ|ยกเลิก|รับสินค้า/i.test(prompt);
    const outstandingRead = !shortPoMutation
      && /\b(?:po(?:s)?|purchase[-\s]+orders?)\b.{0,60}\b(?:out\s+stand(?:ing)?|outstanding|unreceived|not\s+received)\b|\b(?:out\s+stand(?:ing)?|outstanding|unreceived|not\s+received)\b.{0,60}\b(?:po(?:s)?|purchase[-\s]+orders?)\b/i.test(prompt)
      && !/\b(?:pdf|xlsx|excel|spreadsheet|docx|word|export|download|generate|save|create)\b/i.test(prompt);
    // GIS PO Outstanding has its own verified table route in discovery. It is
    // a read-only lookup, not the PO creation/approval conversation flow.
    if (outstandingRead) return false;
    const shortPoStatus = '(?:pending|awaiting|unapproved|approved|completed|complete|cancelled|canceled)';
    const shortPoEntity = "[\\w&'-]+(?:\\s+[\\w&'-]+){0,2}";
    const shortReadOnlyPo = !shortPoMutation && new RegExp(
      `^(?:po|pos|purchase orders?|(?:${shortPoStatus})\\s+po(?:s)?|po(?:s)?\\s+(?:${shortPoStatus}|status|list|details|totals)|${shortPoEntity}\\s+po(?:s)?|${shortPoEntity}\\s+${shortPoStatus}\\s+po(?:s)?|${shortPoStatus}\\s+${shortPoEntity}\\s+po(?:s)?)$`, 'i',
    ).test(prompt.trim());
    // A file request belongs in the in-chat procurement flow even when it is
    // the first message; the assistant can ask which PO set if scope is absent.
    return shortReadOnlyPo || (hasAction && (hasPurchaseOrder || hasInventory || hasSupplier))
      || isDocumentRequestHint(prompt)
      || (/\b(?:pdf|xlsx|excel|spreadsheet|docx|word)\b|(?:ไฟล์\s*pdf|พีดีเอฟ|เอ็กเซล|เอกเซล)/i.test(prompt)
        && (hasPurchaseOrder || hasSupplier));
  }

  function openProduct(product: DiscoveryResult['products'][number]) {
    const sizeChoices = productSizeChoices(product.productType);
    setDrawerOptions({ metal: 'White gold', gemstone: 'Diamond', size: product.productType?.toLowerCase().includes('ring') ? '52' : sizeChoices[0] });
    setActiveProduct(product);
  }

  const activeFacetData = facets.find((facet) => facet.name === activeFacet) ?? facets[0];
  const selectedFacetEntries = Object.entries(selectedFacets);
  const birthdayLookupDraft = Boolean(customerBirthdayPrompt) || isCustomerBirthdayPrompt(query);
  const products = answer?.products ?? [];
  const visibleProducts = inStockOnly ? products.filter((product) => isInStock(product.availability)) : products;

  if (sessionLoading) return <main className="login-shell"><div className="login-card"><LoaderCircle className="spin" /><p className="login-intro">Checking your tenant session…</p></div></main>;
  if (!tenantSession) return <main className="login-shell">
    <div className="login-card"><div className="login-mark"><Sparkles size={20} /></div><p className="eyebrow">FAROAI DISCOVERY</p><h1>Sign in to your tenant</h1>
      <p className="login-intro">Sign in with a tenant administrator account. FaroAI will use the tenant attached to your account for searches and requests.</p>
      <form className="login-form" onSubmit={signIn}>
        <label>Email address<input type="email" autoComplete="username" value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} required /></label>
        <button className="primary-button" disabled={sessionBusy}>{sessionBusy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      {loginError && <p className="form-error" role="alert">{loginError}</p>}
      <a className="back-home" href="/tenant">Tenant workspace settings</a>
    </div>
  </main>;

  return (
    <main className="discovery-shell shopping-shell">
      <header className="shopping-topbar">
        <a className="shopping-wordmark" href="/" aria-label="FaroAI home">faro<span>✦</span></a>
        <span className="shopping-tenant-name" title={tenantSession.tenant.id}>{tenantSession.tenant.name}</span>
        <a className="shopping-platform-link" href="/admin">Platform</a>
        <button className="shopping-signout" type="button" onClick={() => void signOut()} disabled={sessionBusy}><LogOut size={14} /> Sign out</button>
        <button className="guide-collapse" type="button" aria-label={guideOpen ? 'Collapse shopping preferences' : 'Expand shopping preferences'} onClick={() => setGuideOpen((open) => !open)}>
          {guideOpen ? <Minus size={17} /> : <Plus size={16} />}
        </button>
      </header>

      <section className="shopping-search-area" aria-label="Jewelry search">
        <form className="shopping-search-form" onSubmit={(event) => { event.preventDefault(); search(); }}>
          <label className="sr-only" htmlFor="faro-query">Search for jewelry</label>
          <input
            ref={inputRef}
            id="faro-query"
            value={query}
          onChange={(event) => {
            const nextQuery = event.target.value;
            setQuery(nextQuery);
            // Do not leave a previous catalog answer beneath a newly typed
            // customer lookup; otherwise it looks as if the birthday query ran.
            setAnswer(null);
            setError('');
            setProductPrompt(null);
            setCustomerBirthdayPrompt(null);
            setProcurementPrompt(null);
            if (documentFile) setConsented(false);
          }}
            placeholder={documentFile ? 'Try: “Add this document to a PO” or “ช่วยทำ PO จากเอกสารนี้”…' : 'Ask FaroAI or search for jewelry…'}
            maxLength={500}
            autoComplete="off"
          />
          <button className="shopping-search-icon" type="button" aria-label="Clear search" onClick={() => { setQuery(''); if (documentFile) setConsented(false); }}><X size={18} /></button>
          <input ref={imageInputRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose jewelry reference image" onChange={(event) => selectReferenceImage(event.target.files?.[0])} />
          <button className={`shopping-search-icon ${referenceImage ? 'is-listening' : ''}`} type="button" disabled={Boolean(documentFile) || documentBusy} aria-label={referenceImage ? `Remove ${referenceImage.name}` : 'Search using a jewelry image'} title={referenceImage ? `Remove ${referenceImage.name}` : 'Search using a jewelry image'} onClick={() => referenceImage ? setReferenceImage(null) : imageInputRef.current?.click()}>
            {referenceImage ? <X size={18} /> : <Camera size={19} />}
          </button>
          <input ref={documentInputRef} className="sr-only" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" aria-label="Choose a business document" onChange={(event) => void selectDocument(event.currentTarget.files?.[0])} />
          <button className={`shopping-search-icon ${documentFile ? 'is-listening' : ''}`} type="button" disabled={Boolean(documentJob) || documentBusy} aria-label={documentFile ? `Remove ${documentFile.name}` : 'Attach a business document'} title={documentFile ? `Remove ${documentFile.name}` : 'Attach a business document'} onClick={() => documentFile ? (setDocumentFile(null), setDocumentRetention(null), setDocumentError(''), setDocumentPrompt(''), setConsented(false), documentInputRef.current && (documentInputRef.current.value = '')) : documentInputRef.current?.click()}>
            <Paperclip size={19} />
          </button>
          <button className={`shopping-search-icon ${listening ? 'is-listening' : ''}`} type="button" onClick={startVoice} aria-label="Start voice search" title="Start voice search"><Mic size={20} /></button>
          <button ref={searchButtonRef} className="shopping-submit" type="submit" aria-label={documentFile ? 'Send document' : 'Search'} title={documentFile ? 'Send document' : 'Search'} disabled={pending || documentBusy || documentPolicyBusy || (Boolean(documentFile) && !documentRetention) || (!query.trim() && !documentFile)}>
            {pending || documentBusy ? <LoaderCircle size={19} className="spin" /> : <ArrowRight size={21} />}
          </button>
        </form>
        {promptSuggestions.length > 0 && !pending && !documentFile && <section className="prompt-suggestions" aria-label="Related prompts">
          <p>Related prompts</p>
          <div>{promptSuggestions.map((item) => <div className="prompt-suggestion-item" key={item.id}>
            <button className="prompt-suggestion-fill" type="button" onClick={() => { setQuery(item.prompt); inputRef.current?.focus(); }} title={`Fill prompt · ${item.module.replaceAll('_', ' ')}`}>
              <span>{item.prompt}</span><small>{item.module.replaceAll('_', ' ')}</small>
            </button>
            <button className="prompt-suggestion-dismiss" type="button" aria-label={`Hide ${item.prompt} for this tenant`} title="Hide this suggestion for this tenant" disabled={promptSuggestionBusy === item.id} onClick={() => void dismissPromptSuggestion(item.id)}>
              {promptSuggestionBusy === item.id ? <LoaderCircle size={14} className="spin" /> : <X size={14} />}
            </button>
          </div>)}</div>
        </section>}
        {documentFile && <div className="document-attachment-chip" role="status"><Paperclip size={15} /><span>{documentFile.name}</span><small>{(documentFile.size / 1048576).toFixed(1)} MiB</small><button type="button" aria-label="Remove attached document" onClick={() => { setDocumentFile(null); setDocumentRetention(null); setDocumentError(''); setConsented(false); if (documentInputRef.current) documentInputRef.current.value = ''; }}><X size={15} /></button></div>}
        {documentFile && documentRetention && <p className="document-attachment-note">{isDocumentPoCreationRequest(query)
          ? `Send for local OCR and PO review · Extracted text may be sent to your configured AI model · File kept up to ${documentRetention.source_hours} hours · Review data up to ${documentRetention.review_days} days`
          : `Send for local OCR only · File kept up to ${documentRetention.source_hours} hours · OCR text up to ${documentRetention.review_days} days${query.trim() ? ' · Your message will appear as a note; AI will not analyze it yet' : ''}`}</p>}
        {documentError && <p className="shopping-error" role="alert">{documentError}</p>}
        {documentJob && <section className="document-chat-result" aria-live="polite" aria-label="Document OCR result">
          <div className="document-chat-heading"><div><strong>{documentJob.source?.file_name ?? 'Business document'}</strong><span>{documentJob.status === 'queued' || documentJob.status === 'validating' || documentJob.status === 'processing' ? 'Reading document…' : documentJob.status === 'needs_review' && documentJob.model_processing_consented && isDocumentPoCreationRequest(documentPrompt) ? 'Preparing PO preview…' : documentJob.status === 'needs_review' ? 'OCR text ready' : documentJob.status.replaceAll('_', ' ')}</span></div><button type="button" onClick={() => void deleteDocument()} disabled={documentBusy} aria-label="Delete uploaded document and OCR data"><X size={16} /></button></div>
          {documentPrompt && <p className="document-chat-prompt">{documentPrompt}</p>}
          {(documentJob.status === 'queued' || documentJob.status === 'validating' || documentJob.status === 'processing') && <p className="document-chat-progress"><LoaderCircle size={15} className="spin" /> Extracting text locally. This does not send the file to an AI model.</p>}
          {documentJob.status === 'needs_review' && <>
            <p className="document-chat-limitation">{documentJob.model_processing_consented && isDocumentPoCreationRequest(documentPrompt)
              ? 'FaroAI is checking the recognized text against GIS and preparing a PO preview now. Correct the text below and retry if needed. Nothing is written to GIS until you confirm the verified PO preview.'
              : 'OCR and text review only. To prepare a PO, attach the document again and ask naturally, for example: “Add this document to a PO.”'}</p>
            {(documentJob.pages ?? []).map((page) => <div className="document-chat-page" key={page.page_number}><strong>Page {page.page_number}</strong><pre>{page.ocr_text || page.blocks?.map((block) => block.text).join('\n') || 'No text was recognized on this page.'}</pre></div>)}
            {documentJob.model_processing_consented && isDocumentPoCreationRequest(documentPrompt) && procurementPrompt && <DocumentPoCorrectionForm
              key={`${documentJob.id}-${documentJob.correction_version ?? 0}`}
              sourceText={documentOcrDraft || initialDocumentOcrText(documentJob)}
              busy={documentCorrectionBusy}
              onSubmit={(correction) => void retryDocumentPoWithStructuredCorrections(correction)}
            />}
            <label className="document-chat-edit-label" htmlFor="document-ocr-correction">Edit recognized document text</label>
            <textarea id="document-ocr-correction" className="document-chat-ocr-editor" value={documentOcrDraft} onChange={(event) => setDocumentOcrDraft(event.target.value)} maxLength={100000} rows={12} disabled={documentCorrectionBusy} />
            <p className="document-chat-edit-help">Edits are saved to this tenant-scoped document review and used for the PO request. The original page image and OCR evidence remain unchanged.</p>
            <div className="document-chat-actions">
              <button type="button" onClick={() => void saveDocumentCorrectionOnly()} disabled={documentCorrectionBusy || !documentOcrDraft.trim()}>
                {documentCorrectionBusy ? <LoaderCircle size={14} className="spin" /> : null} Save OCR corrections
              </button>
              {documentJob.model_processing_consented && isDocumentPoCreationRequest(documentPrompt) && procurementPrompt && documentOcrDraft.trim() !== (documentJob.corrected_ocr_text ?? initialDocumentOcrText(documentJob)) && <button className="is-primary" type="button" onClick={() => void retryDocumentPoWithCorrections()} disabled={documentCorrectionBusy || !documentOcrDraft.trim()}>
                {documentCorrectionBusy ? <LoaderCircle size={14} className="spin" /> : <ArrowRight size={14} />} Save corrections and retry PO review
              </button>}
            </div>
          </>}
          {['rejected', 'failed', 'expired', 'cancelled'].includes(documentJob.status) && <p className="shopping-error">{documentJob.error_code === 'no_document_text_detected' ? 'No document text was detected. Try a clearer scan or a PDF with selectable text.' : 'FaroAI could not process this file. No GIS record was changed.'}</p>}
        </section>}
        {referenceImage && <p className="shopping-inline-note" role="status">Image selected: {referenceImage.name}. The image is analyzed for this search and is not saved.</p>}
        {birthdayLookupDraft && !customerBirthdayPrompt && <p className="shopping-inline-note" role="status">Customer birthday lookup · results come from this tenant’s GIS customer records.</p>}
        {!birthdayLookupDraft && selectedFacetEntries.length > 0 && <div className="shopping-selected-tags" aria-label="Selected shopping preferences">
          <span className="shopping-selected-label">Selected preferences</span>
          {selectedFacetEntries.map(([facet, value]) => <button key={facet} type="button" className="shopping-selected-tag" onClick={() => applyFacet(facet, value)} aria-label={`Remove ${facet}: ${value}`}>
            {facet}: {value}<X size={12} />
          </button>)}
          <button type="button" className="shopping-clear-tags" onClick={clearFacets}>Clear all</button>
        </div>}

        {!birthdayLookupDraft && !documentFile && !documentJob && !productPrompt && !pending && guideOpen && <section className="shopping-guide" aria-label="Optional shopping preferences">
          <div className="facet-tabs" role="tablist" aria-label="Shopping preferences">
            {facets.map((facet) => <button key={facet.name} type="button" role="tab" aria-selected={activeFacet === facet.name} className={`facet-tab ${activeFacet === facet.name ? 'is-active' : ''}`} onClick={() => setActiveFacet(facet.name)}>{facet.name}</button>)}
          </div>
          <div className="facet-options" role="tabpanel" aria-label={activeFacetData.name}>
            <p>{activeFacetData.name}</p>
            <div className="facet-option-list">
              {activeFacetData.values.map((value) => <button key={value} type="button" aria-pressed={selectedFacets[activeFacetData.name] === value} className={`facet-option ${selectedFacets[activeFacetData.name] === value ? 'is-selected' : ''}`} onClick={() => applyFacet(activeFacetData.name, value)}>{value}</button>)}
            </div>
          </div>
        </section>}

        {!birthdayLookupDraft && !documentJob && !productPrompt && !answer && <>
        <div className="shopping-consent">
          <label><input type="checkbox" checked={consented} onChange={(event) => { const checked = event.target.checked; setConsented(checked); if (checked) { setError(''); setDocumentError(''); requestAnimationFrame(() => searchButtonRef.current?.focus()); } }} /><span>{documentFile && isDocumentPoCreationRequest(query)
            ? 'I agree to let FaroAI send this document’s extracted OCR text to my configured AI model to prepare a PO preview.'
            : 'I agree to let FaroAI process my question to provide a response.'}</span></label>
          <span>{documentFile && isDocumentPoCreationRequest(query)
            ? 'Only extracted text is sent; the source file and page images stay local. GIS is not changed until you confirm its verified PO preview. Editing this prompt requires consent again; training and shared learning stay off.'
            : 'AI improvement is optional and off unless you opt in below.'}</span>
        </div>
          {!documentFile && <div className="shopping-consent shopping-learning-consent">
          <label><input type="checkbox" checked={knowledgeImprovementConsented} onChange={(event) => { const checked = event.target.checked; setKnowledgeImprovementConsented(checked); if (checked) requestAnimationFrame(() => searchButtonRef.current?.focus()); }} /><span>Allow this scrubbed question and AI answer to be reviewed as knowledge for this tenant's search.</span></label>
        </div>}
        {!documentFile && (trainingOptions.local || trainingOptions.shared) && <div className="shopping-consent shopping-learning-consent">
          {trainingOptions.local && <label><input type="checkbox" checked={trainingLocalConsented} onChange={(event) => setTrainingLocalConsented(event.target.checked)} /><span>Allow this scrubbed question and AI answer to be reviewed for improving this organization's local model. It will not be shared with other tenants.</span></label>}
          {trainingOptions.shared && <label><input type="checkbox" checked={trainingSharedConsented} onChange={(event) => setTrainingSharedConsented(event.target.checked)} /><span>Allow this scrubbed question and AI answer to be reviewed for a FaroAI shared model that may help other customers.</span></label>}
        </div>}
        </>}
        {voiceMessage && <p className="shopping-inline-note" role="status">{voiceMessage}</p>}
        {error && <p className="shopping-error" role="alert">{error}</p>}
      </section>

      {procurementPrompt && <ProcurementAssistant key={`${procurementPrompt}-${procurementDocumentJobId ?? ''}-${procurementRunId}`} initialPrompt={procurementPrompt} documentJobId={procurementDocumentJobId} onCancel={() => { setProcurementPrompt(null); setProcurementDocumentJobId(null); }} />}

      {customerBirthdayPrompt && tenantSession && <CustomerBirthdayAssistant key={customerBirthdayPrompt} tenantId={tenantSession.tenant.id} prompt={customerBirthdayPrompt} onClose={() => setCustomerBirthdayPrompt(null)} />}

      {productPrompt && <section className="catalog-results product-prompt-results" aria-live="polite" aria-label="Create GIS products">
        <ProductCreation key={productPrompt} promptText={productPrompt} onCancel={() => setProductPrompt(null)} />
      </section>}

      {pending && <p className="shopping-loading" role="status"><LoaderCircle size={16} className="spin" /> Finding the right pieces for you…</p>}
      {answer && <section className="catalog-results" aria-live="polite" aria-label="Search results">
        {answer.products.length === 0 && answer.answer && !answer.salesReport && !answer.purchaseOrders && !answer.outstandingPurchaseOrders && !answer.exchangeTransactions && !answer.posMenuRecords && <p className="catalog-answer">{answer.answer}</p>}
        {answer.promptSuggestions.length > 0 && <section className="prompt-suggestions" aria-label="Suggested prompts">
          <p>Did you mean?</p>
          <div>{answer.promptSuggestions.map((suggestion) => <button key={suggestion} type="button" disabled={pending}
            onClick={() => search(suggestion)}>{suggestion}<ArrowRight size={14} /></button>)}</div>
        </section>}
        {answer.salesReport && <section className="sales-report-result" aria-label={salesReportNames[answer.salesReport.report_type] ?? 'GIS sales report'}>
          <div className="sales-report-heading">
            <div><span>GIS SALES REPORT · READ ONLY</span><h2>{salesReportNames[answer.salesReport.report_type] ?? 'Sales report'}</h2></div>
            <span>{reportCell(answer.salesReport.pagination?.total ?? answer.salesReport.data.length)} rows</span>
          </div>
          {Boolean(answer.salesReport.totals && typeof answer.salesReport.totals === 'object' && Object.keys(answer.salesReport.totals as object).length > 0) &&
            <dl className="sales-report-totals">{Object.entries(answer.salesReport.totals as Record<string, unknown>).slice(0, 8).map(([key, value]) =>
              <div key={key}><dt>{reportLabel(key)}</dt><dd>{reportCell(value)}</dd></div>)}</dl>}
          <SalesReportChart rows={answer.salesReport.data} />
          {answer.salesReport.data.length ? <div className="sales-report-table-wrap"><table className="sales-report-table">
            <thead><tr>{Object.keys(answer.salesReport.data[0]).filter((key) => key.trim().toLowerCase() !== 'children').map((key) => <th key={key}>{reportLabel(key)}</th>)}</tr></thead>
            <tbody>{answer.salesReport.data.map((row, rowIndex) => <tr key={rowIndex}>
              {Object.keys(answer.salesReport!.data[0]).filter((key) => key.trim().toLowerCase() !== 'children').map((key) => <td key={key}><SalesReportCell column={key} value={row[key]} /></td>)}
            </tr>)}</tbody>
          </table></div> : <p className="sales-report-empty">No records were returned for this report period.</p>}
          {answer.salesReport.pagination && <p className="sales-report-pagination">Page {reportCell(answer.salesReport.pagination.page ?? 1)} · {reportCell(answer.salesReport.pagination.total ?? answer.salesReport.data.length)} total records</p>}
          <p className="sales-report-source">Report data retrieved from the tenant’s GIS through its approved MCP connection.</p>
        </section>}
        {answer.outstandingPurchaseOrders && <section className="sales-report-result" aria-label="PO outstanding results">
          <div className="sales-report-heading"><div><span>GIS PURCHASE · READ ONLY</span><h2>PO outstanding</h2></div>
            <span>{answer.outstandingPurchaseOrders.total} POs</span></div>
          {answer.outstandingPurchaseOrders.rows.length > 0 ? <div className="sales-report-table-wrap"><table className="sales-report-table">
            <thead><tr><th>PO</th><th>Supplier</th><th>Location</th><th>Date</th><th>Delivery</th><th>Remaining qty</th><th>Remaining amount</th><th>Status</th></tr></thead>
            <tbody>{answer.outstandingPurchaseOrders.rows.map((row, index) => <tr key={`${row.po_no}-${index}`}>
              <td>{row.po_no || '—'}</td><td>{row.supplier_name || '—'}</td><td>{row.location_name || '—'}</td>
              <td>{outstandingDate(row.transaction_date)}</td><td>{outstandingDate(row.delivery_date)}</td>
              <td>{row.outstanding_quantity ?? '—'}</td><td>{row.outstanding_amount ?? '—'}</td><td>{row.status || '—'}</td>
            </tr>)}</tbody>
          </table></div> : <p className="sales-report-empty">No outstanding purchase orders were found.</p>}
        </section>}
        {answer.purchaseOrders && <section className="sales-report-result" aria-label="GIS purchase orders">
          <div className="sales-report-heading"><div><span>GIS PURCHASE · READ ONLY</span>
            <h2>{answer.purchaseOrders.statusFilter === 3 ? 'Approved purchase orders' : 'Purchase orders'}</h2></div>
            <span>{answer.purchaseOrders.total} POs</span></div>
          {answer.purchaseOrders.rows.length > 0 ? <div className="sales-report-table-wrap"><table className="sales-report-table">
            <thead><tr><th>PO</th><th>Date</th><th>Supplier</th><th>Location</th><th>Items</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>{answer.purchaseOrders.rows.map((row, index) => <tr key={`${row.po_no}-${index}`}>
              <td>{row.po_no || '—'}</td><td>{outstandingDate(row.transaction_date ?? '')}</td>
              <td>{row.supplier_name || '—'}</td><td>{row.location_name || '—'}</td>
              <td>{row.line_count}{row.lines.length > 0 && <ul className="purchase-order-line-list">
                {row.lines.slice(0, 3).map((line, lineIndex) => <li key={`${line.sku ?? line.name ?? 'item'}-${lineIndex}`}>
                  {line.name || line.sku || 'Item'}{line.ordered_quantity !== null ? ` · qty ${reportCell(line.ordered_quantity)}` : ''}
                </li>)}
                {row.lines.length > 3 && <li>+{row.lines.length - 3} more items</li>}
              </ul>}</td>
              <td>{row.total_amount !== null ? `${reportCell(row.total_amount)}${row.currency ? ` ${row.currency}` : ''}` : '—'}</td>
              <td>{row.status.name || (row.status.code === 3 ? 'approved' : reportCell(row.status.code))}</td>
            </tr>)}</tbody>
          </table></div> : <p className="sales-report-empty">
            {answer.purchaseOrders.statusFilter === 3 ? 'No approved purchase orders were found.' : 'No purchase orders were found.'}
          </p>}
          {answer.purchaseOrders.total > answer.purchaseOrders.rows.length && <p className="sales-report-pagination">
            Showing {answer.purchaseOrders.rows.length} of {answer.purchaseOrders.total} purchase orders.
          </p>}
          <p className="sales-report-source">Read-only records retrieved from this tenant’s GIS through its approved MCP connection.</p>
        </section>}
        {answer.exchangeTransactions && <section className="sales-report-result" aria-label="GIS Exchange transactions">
          <div className="sales-report-heading"><div><span>GIS EXCHANGE · READ ONLY</span><h2>Exchange transactions</h2></div>
            <span>{reportCell(answer.exchangeTransactions.pagination.total_transactions ?? answer.exchangeTransactions.rows.length)} transactions</span></div>
          {answer.exchangeTransactions.rows.length > 0 ? (() => {
            const columns = [...new Set(answer.exchangeTransactions!.rows.flatMap((row) => Object.keys(row)))];
            return <div className="sales-report-table-wrap"><table className="sales-report-table">
              <thead><tr>{columns.map((key) => <th key={key}>{reportLabel(key)}</th>)}</tr></thead>
              <tbody>{answer.exchangeTransactions!.rows.map((row, index) => <tr key={`${String(row.transaction_number ?? 'exchange')}-${index}`}>
                {columns.map((key) => <td key={key}>{key === 'date' ? outstandingDate(String(row[key] ?? '')) : reportCell(row[key])}</td>)}
              </tr>)}</tbody>
            </table></div>;
          })() : <p className="sales-report-empty">No Exchange transactions were found for the requested period.</p>}
          {typeof answer.exchangeTransactions.pagination.total_pages === 'number' && answer.exchangeTransactions.pagination.total_pages > 1 &&
            <p className="sales-report-pagination">Page {reportCell(answer.exchangeTransactions.pagination.page)} of {reportCell(answer.exchangeTransactions.pagination.total_pages)} · {reportCell(answer.exchangeTransactions.pagination.page_lines ?? answer.exchangeTransactions.rows.length)} {typeof answer.exchangeTransactions.pagination.page_lines === 'number' ? 'line items' : 'records'} shown</p>}
          {typeof answer.exchangeTransactions.pagination.total_pages === 'number' && answer.exchangeTransactions.pagination.total_pages > 1 && (() => {
            const page = typeof answer.exchangeTransactions!.pagination.page === 'number' ? answer.exchangeTransactions!.pagination.page : 1;
            const pages = answer.exchangeTransactions!.pagination.total_pages as number;
            const basePrompt = query.replace(/\bpage\s*\d{1,4}\b/i, '').trim();
            return <div className="sales-report-pagination-controls" aria-label="Exchange transaction pagination">
              <button type="button" disabled={pending || page <= 1} onClick={() => search(`${basePrompt} page ${page - 1}`)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button type="button" disabled={pending || page >= pages} onClick={() => search(`${basePrompt} page ${page + 1}`)}>Next</button>
            </div>;
          })()}
          <p className="sales-report-source">Read-only records retrieved from this tenant’s GIS through its approved MCP connection.</p>
        </section>}
        {answer.posMenuRecords && <section className="sales-report-result" aria-label={`GIS ${answer.posMenuRecords.title}`}>
          <div className="sales-report-heading"><div><span>GIS POS · READ ONLY</span><h2>{answer.posMenuRecords.title}</h2></div>
            <span>{reportCell(answer.posMenuRecords.total)} records</span></div>
          {answer.posMenuRecords.rows.length > 0 ? (() => {
            const columns = [...new Set(answer.posMenuRecords!.rows.flatMap((row) => Object.keys(row)))];
            return <div className="sales-report-table-wrap"><table className="sales-report-table">
              <thead><tr>{columns.map((key) => <th key={key}>{reportLabel(key)}</th>)}</tr></thead>
              <tbody>{answer.posMenuRecords!.rows.map((row, index) => <tr key={`${String(row.id ?? row.reference ?? row.number ?? index)}-${index}`}>
                {columns.map((key) => <td key={key}>{reportCell(row[key])}</td>)}
              </tr>)}</tbody>
            </table></div>;
          })() : <p className="sales-report-empty">No matching GIS records were found.</p>}
          {answer.posMenuRecords.total > answer.posMenuRecords.rows.length && <p className="sales-report-pagination">
            {answer.posMenuRecords.rows.length > 0
              ? `Showing ${answer.posMenuRecords.offset + 1}–${answer.posMenuRecords.offset + answer.posMenuRecords.rows.length} of ${answer.posMenuRecords.total} records.`
              : `${answer.posMenuRecords.total} matching records.`}
            {' '}Page {Math.floor(answer.posMenuRecords.offset / answer.posMenuRecords.limit) + 1} of {Math.max(1, Math.ceil(answer.posMenuRecords.total / answer.posMenuRecords.limit))}.
          </p>}
          {answer.posMenuRecords.total > answer.posMenuRecords.limit && (() => {
            const page = Math.floor(answer.posMenuRecords.offset / answer.posMenuRecords.limit) + 1;
            const pages = Math.ceil(answer.posMenuRecords.total / answer.posMenuRecords.limit);
            const basePrompt = query.replace(/\b(?:page|pg)\s*\d{1,4}\b|หน้า\s*\d{1,4}/i, '').trim();
            return <div className="sales-report-pagination-controls" aria-label="GIS records pagination">
              <button type="button" disabled={pending || page <= 1} onClick={() => search(`${basePrompt} page ${page - 1}`)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button type="button" disabled={pending || page >= pages} onClick={() => search(`${basePrompt} page ${page + 1}`)}>Next</button>
            </div>;
          })()}
          <p className="sales-report-source">Read-only records retrieved from this tenant’s GIS through its approved MCP connection.</p>
        </section>}
        {postAnswerFollowUps(answer, query).length > 0 && <section className="post-answer-follow-ups" aria-label="Related follow-up prompts">
          <p>Continue with</p>
          <div>{postAnswerFollowUps(answer, query).map((item) => <button key={item.prompt} type="button" disabled={pending}
            onClick={() => search(item.prompt)}>{item.label}<ArrowRight size={14} /></button>)}</div>
        </section>}
        {answer.products.length > 0 && <>
        <div className="catalog-results-head">
          <div><span>Showing ({visibleProducts.length})</span></div>
          <label className="stock-toggle"><input type="checkbox" checked={inStockOnly} onChange={(event) => setInStockOnly(event.target.checked)} /><span>In stock only</span></label>
        </div>
        {visibleProducts.length > 0 ? <div className="catalog-card-grid">
          {visibleProducts.map((product, index) => <article className="catalog-product-card" key={product.id ?? product.sku ?? index}>
            <div className="catalog-image-frame">
              <ProductImage src={product.image} productName={product.name ?? 'Jewelry'} className="catalog-product-image" />
            </div>
            <h2 className="catalog-product-name">{product.name ?? 'Jewelry selection'}</h2>
            <p className="catalog-product-sku">{product.sku ?? 'Curated for you'}</p>
            <div className="catalog-product-meta">
              <div>{product.price !== null && product.price !== undefined && product.currency ? <p className="catalog-product-price">{money(product.price, product.currency)}</p> : <p className="catalog-product-price catalog-price-pending">&nbsp;</p>}
                {product.availability && <p className={`catalog-product-stock ${isInStock(product.availability) ? 'is-available' : ''}`}>{product.availability.replaceAll('_', ' ')}</p>}
              </div>
              <button className="catalog-add-button" type="button" aria-label={`Choose options for ${product.name ?? 'jewelry'}`} onClick={() => openProduct(product)}><Plus size={21} strokeWidth={1.4} /></button>
            </div>
            {product.summary && <p className="catalog-product-summary">{product.summary}</p>}
          </article>)}
        </div> : <div className="catalog-empty">No in-stock pieces in these results.</div>}
        </>}
        {answer.sources.some((source) => source.kind === 'mcp') && <p className="catalog-source-note">Product details provided by {answer.sources.filter((source) => source.kind === 'mcp').map((source) => source.label).filter(Boolean).join(', ') || 'a connected MCP source'}.</p>}
        {answer.sources.length > 0 && !answer.sources.some((source) => source.kind === 'mcp') && <p className="catalog-source-note">Retrieved {answer.sources.length} approved knowledge source{answer.sources.length === 1 ? '' : 's'}; relevance may vary.</p>}
      </section>}

      <footer className="shopping-footer">Thoughtful discoveries, guided by FaroAI</footer>

      {debugPromptMode && <>
        {!debugPromptPanelOpen ? <button className="debug-prompt-launcher" type="button" onClick={() => setDebugPromptPanelOpen(true)}>
          Prompt tester · {debugPrompts.length || 801}
        </button> : <aside className="debug-prompt-panel" aria-label="Debug prompt catalog">
          <header className="debug-prompt-panel-header">
            <div><strong>Prompt tester</strong><span>{debugPrompts.length || 801} prompts · click to fill, then submit manually</span></div>
            <button type="button" aria-label="Minimize prompt tester" onClick={() => setDebugPromptPanelOpen(false)}>−</button>
          </header>
          <label className="sr-only" htmlFor="debug-prompt-filter">Filter prompt list</label>
          <input id="debug-prompt-filter" className="debug-prompt-filter" value={debugPromptFilter}
            onChange={(event) => { setDebugPromptFilter(event.target.value); setDebugPromptPage(0); }} placeholder="Filter by prompt or module…" />
          <div className="debug-prompt-list" aria-live="polite">
            {debugPromptLoading ? <p className="debug-prompt-empty">Loading prompt catalog…</p> : visibleDebugPrompts.length ? visibleDebugPrompts.map((item) =>
              <button key={item.id} type="button" className="debug-prompt-option" onClick={() => fillDebugPrompt(item.prompt)} title="Fill the search box; this will not submit automatically">
                <span>{item.prompt}</span><small>{item.module}</small>
              </button>) : <p className="debug-prompt-empty">No prompts match this filter.</p>}
          </div>
          <footer className="debug-prompt-pagination">
            <span>{filteredDebugPrompts.length ? `${Math.min(debugPromptPage, debugPromptPageCount - 1) + 1} / ${debugPromptPageCount}` : '0 prompts'}</span>
            <div><button type="button" disabled={debugPromptPage <= 0} onClick={() => setDebugPromptPage((page) => Math.max(0, page - 1))}>Previous</button>
              <button type="button" disabled={debugPromptPage >= debugPromptPageCount - 1} onClick={() => setDebugPromptPage((page) => Math.min(debugPromptPageCount - 1, page + 1))}>Next</button></div>
          </footer>
        </aside>}
      </>}

      {activeProduct && <div className="product-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveProduct(null); }}>
        <aside className="product-option-drawer" role="dialog" aria-modal="true" aria-label={`${activeProduct.name ?? 'Jewelry'} options`}>
          <button className="drawer-close" type="button" aria-label="Close product options" onClick={() => setActiveProduct(null)}><X size={18} /></button>
          <div className="drawer-product-image">
            <ProductImage src={activeProduct.image} productName={activeProduct.name ?? 'Jewelry'} className="drawer-product-image-content" />
          </div>
          <h2>{activeProduct.name ?? 'Jewelry selection'}</h2>
          <p className="drawer-sku">{activeProduct.sku ?? 'Curated for you'}</p>
          <label className="drawer-select"><span className="sr-only">Metal</span><select value={drawerOptions.metal} onChange={(event) => setDrawerOptions((current) => ({ ...current, metal: event.target.value }))}><option>White gold</option><option>Yellow gold</option><option>Rose gold</option><option>Platinum</option></select><ChevronDown size={15} /></label>
          <label className="drawer-select"><span className="sr-only">Gemstone</span><select value={drawerOptions.gemstone} onChange={(event) => setDrawerOptions((current) => ({ ...current, gemstone: event.target.value }))}><option>Diamond</option><option>Sapphire</option><option>Pearl</option><option>Emerald</option><option>Ruby</option></select><ChevronDown size={15} /></label>
          <label className="drawer-select"><span className="sr-only">Size</span><select value={drawerOptions.size} onChange={(event) => setDrawerOptions((current) => ({ ...current, size: event.target.value }))}>{productSizeChoices(activeProduct.productType).map((size) => <option key={size}>{size}</option>)}</select><ChevronDown size={15} /></label>
          <button className="drawer-add-button" type="button">Add to Order</button>
        </aside>
      </div>}
    </main>
  );
}
