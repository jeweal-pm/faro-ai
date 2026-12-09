'use client';

import { FormEvent, Fragment, useCallback, useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, Coins, Image, LoaderCircle, LogOut, ShieldCheck, Sparkles } from 'lucide-react';
import { McpConnections, requestApi } from '../admin/AdminConsole';
import FaroAIApiCredentials from './FaroAIApiCredentials';

type TenantSession = { email: string; tenant: { id: string; name: string; status: string }; expires_in_seconds: number };
type ProductImageJob = {
  id: string; status: string; embedding_model: string; tag_model_id: string | null; scanned_products: string; eligible_images: string;
  current_images: string; missing_images: string; invalid_images: string; completed_images: string;
  failed_images: string; error_code: string | null; created_by_email: string | null; started_by_email: string | null;
  created_at: string; started_at: string | null; finished_at: string | null; updated_at: string;
};
type ProductImageHistoryPage = { items: ProductImageJob[]; total: string; limit: number; offset: number };
type ProductImageJobItem = { product_id: string; sku: string; product_name: string | null; visual_tags: { item_types?: string[]; visible_colors?: string[]; stone_shapes?: string[]; design_features?: string[]; search_tags?: string[] }; status: string; error_code: string | null; updated_at: string };
type ProductImageJobItemPage = { items: ProductImageJobItem[]; total: string; limit: number; offset: number };
type ImageReindexStatus = {
  credits: { available: string; reserved: string; consumed: string };
  gis_connection: { connected: boolean };
  catalog_image_tool_approved: boolean;
  selected_model: string | null;
  selected_tag_model: string | null;
  image_search: { ready: boolean; indexed_model: string | null; indexed_tag_model: string | null; indexed_products: string; requires_reindex: boolean };
  can_preview: boolean;
  can_start: boolean;
  latest_job: ProductImageJob | null;
  blockers: { code: string; message: string }[];
};

function formatCredits(value: string | undefined) {
  try { return BigInt(value ?? '0').toLocaleString(); } catch { return '0'; }
}

function isZeroCount(value: string | undefined) {
  try { return BigInt(value ?? '0') === BigInt(0); } catch { return false; }
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '—' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function ProductImageReindex({ onOpenMcp, onSessionExpired }: { onOpenMcp: () => void; onSessionExpired: () => void }) {
  const [status, setStatus] = useState<ImageReindexStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [history, setHistory] = useState<ProductImageHistoryPage | null>(null);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [jobItems, setJobItems] = useState<ProductImageJobItemPage | null>(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [itemsError, setItemsError] = useState('');

  const loadStatus = useCallback(async (showLoading = true) => {
    if (showLoading) setLoadingStatus(true);
    setStatusError('');
    try {
      const result = await requestApi<ImageReindexStatus>('/api/tenant', '/product-image-reindex/status');
      if (!result.success || !result.data) {
        setStatus(null);
        if (result.error === 'unauthorized') { onSessionExpired(); return; }
        setStatusError(result.message ?? 'Image reindex status could not be loaded.'); return;
      }
      setStatus(result.data);
    } catch { setStatus(null); setStatusError('Image reindex status could not be loaded.'); }
    finally { if (showLoading) setLoadingStatus(false); }
  }, [onSessionExpired]);

  const loadHistory = useCallback(async (offset = 0, showLoading = true) => {
    if (showLoading) setLoadingHistory(true);
    setHistoryError('');
    try {
      const result = await requestApi<ProductImageHistoryPage>('/api/tenant', `/product-image-reindex/history?limit=10&offset=${offset}`);
      if (!result.success || !result.data) {
        if (result.error === 'unauthorized') { onSessionExpired(); return; }
        setHistoryError(result.message ?? 'Reindex history could not be loaded.'); return;
      }
      setHistory(result.data);
      setHistoryOffset(offset);
    } catch { setHistoryError('Reindex history could not be loaded.'); }
    finally { if (showLoading) setLoadingHistory(false); }
  }, [onSessionExpired]);

  const loadJobItems = useCallback(async (jobId: string, offset = 0) => {
    setLoadingItems(true); setItemsError('');
    try {
      const result = await requestApi<ProductImageJobItemPage>('/api/tenant', `/product-image-reindex/jobs/${jobId}/items?limit=25&offset=${offset}`);
      if (!result.success || !result.data) {
        if (result.error === 'unauthorized') { onSessionExpired(); return; }
        setItemsError(result.message ?? 'Product list could not be loaded.'); return;
      }
      setExpandedJobId(jobId);
      setJobItems(result.data);
    } catch { setItemsError('Product list could not be loaded.'); }
    finally { setLoadingItems(false); }
  }, [onSessionExpired]);

  useEffect(() => { void loadStatus(); void loadHistory(); }, [loadStatus, loadHistory]);
  const jobStatus = status?.latest_job?.status;
  useEffect(() => {
    if (!jobStatus || !['preview_queued','previewing','queued','processing'].includes(jobStatus)) return;
    const timer = window.setInterval(() => { void loadStatus(false); void loadHistory(historyOffset, false); }, 2500);
    return () => window.clearInterval(timer);
  }, [jobStatus, loadStatus, loadHistory, historyOffset]);

  async function runJobAction(path: string) {
    setBusyAction(true); setActionError('');
    try {
      const result = await requestApi('/api/tenant', path, { method: 'POST', body: '{}' });
      if (!result.success) {
        if (result.error === 'unauthorized') { onSessionExpired(); return; }
        if (result.error === 'preview_model_changed' || result.error === 'preview_tag_model_changed'
          || result.error === 'openrouter_model_not_approved' || result.error === 'image_tag_model_not_approved') {
          await loadStatus(false);
          setActionError(result.error === 'preview_model_changed' || result.error === 'preview_tag_model_changed'
            ? 'The selected embedding or visual-tag model changed. Refresh the catalog preview before starting.'
            : 'An OpenRouter embedding or visual-tag model approval or verified price changed. Status has been refreshed; check the setup requirements before starting.');
          return;
        }
        setActionError(result.message ?? 'The image indexing request could not be completed.'); return;
      }
      await Promise.all([loadStatus(false), loadHistory(0, false)]);
    } catch { setActionError('The image indexing request could not be completed.'); }
    finally { setBusyAction(false); }
  }

  const job = status?.latest_job;
  const running = !!job && ['preview_queued','previewing','queued','processing'].includes(job.status);
  const stalePreview = !!job && job.status === 'ready'
    && (job.embedding_model !== status?.selected_model || job.tag_model_id !== status?.selected_tag_model);
  const completedWithoutNewImages = !!job && job.status === 'completed'
    && isZeroCount(job.eligible_images) && isZeroCount(job.completed_images);
  const historyTotal = Number(history?.total ?? 0);
  const historyPage = Math.floor(historyOffset / 10) + 1;
  const historyPages = Math.max(1, Math.ceil(historyTotal / 10));

  return <section className="panel tenant-image-reindex" aria-labelledby="tenant-image-reindex-title">
    <div className="panel-title"><div><p className="eyebrow">CATALOGUE</p><h2 id="tenant-image-reindex-title"><Image size={17} /> Product image reindex</h2></div>
      <button className="secondary-button" type="button" onClick={() => { void loadStatus(); void loadHistory(0); }} disabled={loadingStatus || loadingHistory}>{loadingStatus || loadingHistory ? 'Checking…' : 'Refresh status'}</button>
    </div>
    <p className="form-footnote">Index this tenant’s GIS product images in its own FaroAI search space. Reindexing uses the separate image credits shown below.</p>
    {statusError && <p className="form-error" role="alert">{statusError}</p>}
    {loadingStatus && !status && <p className="tenant-image-loading"><LoaderCircle className="spin" size={16} /> Checking tenant setup…</p>}
    {status && <>
      <div className="tenant-image-credit-grid" aria-label="Reindex credits">
        <div><span>Available</span><b><Coins size={14} /> {formatCredits(status.credits.available)}</b></div>
        <div><span>Reserved</span><b>{formatCredits(status.credits.reserved)}</b></div>
        <div><span>Consumed</span><b>{formatCredits(status.credits.consumed)}</b></div>
        <div><span>Embedding model</span><b>{status.selected_model ?? 'Not selected'}</b></div>
        <div><span>Visual tag model</span><b>{status.selected_tag_model ?? 'Not selected'}</b></div>
      </div>
      <p className={`form-footnote ${status.image_search.ready ? 'tenant-image-search-ready' : ''}`} role="status">
        Image search: {status.image_search.ready
          ? `${formatCredits(status.image_search.indexed_products)} products indexed with the selected model.`
          : status.image_search.requires_reindex
            ? `The selected embedding or visual-tag model changed. Reindex is needed; current index uses ${status.image_search.indexed_model} for embeddings and ${status.image_search.indexed_tag_model ?? 'no visual tag model'} for tags.`
            : status.image_search.indexed_model
              ? 'The current image index is not ready with the selected OpenRouter model.'
              : 'No product images are indexed yet.'}
      </p>
      <div className={`tenant-image-readiness ${status.can_start || running || completedWithoutNewImages || job?.status === 'completed' ? 'ready' : 'blocked'}`} role="status">
        {status.can_start || running || completedWithoutNewImages || job?.status === 'completed' ? <CircleCheck size={17} /> : <CircleAlert size={17} />}
        <div><b>{running ? `Job ${job?.status}`
          : stalePreview ? 'Preview needs refreshing'
            : completedWithoutNewImages ? 'No new images to index'
              : job?.status === 'completed' ? 'Reindex complete'
                : job?.status === 'partial' ? 'Reindex partly complete'
                  : job?.status === 'failed' ? 'Reindex failed'
                    : status.can_start ? 'Preview ready to start'
                      : job?.status === 'ready' ? 'Preview complete' : 'Setup required'}</b>
          <p>{running ? 'Progress refreshes automatically. Preview only reads GIS catalog metadata; OpenRouter is called only after Start reindex.'
              : stalePreview ? 'The selected embedding or visual-tag model changed after this preview. Refresh the catalog preview before starting; no image credits have been reserved.'
              : completedWithoutNewImages ? `Preview found no new images: ${formatCredits(job?.current_images)} are already indexed, ${formatCredits(job?.missing_images)} have no image, and ${formatCredits(job?.invalid_images)} were skipped. Your OpenRouter setup and credit balance are still saved; no new embedding calls or reindex credits are needed.`
                : job?.status === 'completed' ? `Reindex completed: ${formatCredits(job.completed_images)} images tagged and embedded. Your setup and remaining credit balance are saved.`
                  : job?.status === 'partial' ? `Reindex completed with ${formatCredits(job.failed_images)} failed image(s). Your setup and remaining credit balance are saved.`
                    : job?.status === 'failed' ? `The last reindex job failed (${job.error_code ?? 'image_task_failed'}). Your OpenRouter setup and credit balance are saved; refresh the preview after addressing the job error.`
                      : job?.status === 'ready' ? 'Review the eligible image count and credit balance, then start when ready.'
                        : status.can_start ? 'OpenRouter and the tenant GIS image-listing tool are ready.'
                          : 'Preview reads GIS catalog metadata without calling OpenRouter. Review the setup requirements below; saved settings and credits are retained.'}</p>
        </div>
      </div>
      {job && <div className="tenant-image-job-summary">
        <div><span>Scanned products</span><b>{formatCredits(job.scanned_products)}</b></div>
        <div><span>New images</span><b>{formatCredits(job.eligible_images)}</b></div>
        <div><span>Already current</span><b>{formatCredits(job.current_images)}</b></div>
        <div><span>No image</span><b>{formatCredits(job.missing_images)}</b></div>
        <div><span>Skipped/invalid</span><b>{formatCredits(job.invalid_images)}</b></div>
        <div><span>Embedded</span><b>{formatCredits(job.completed_images)} / {formatCredits(job.eligible_images)}</b></div>
        <div><span>Failed</span><b>{formatCredits(job.failed_images)}</b></div>
        <div><span>Job</span><b>{job.status}</b></div>
      </div>}
      {job?.status === 'ready' && <p className="form-footnote">Starting will reserve {formatCredits(job.eligible_images)} reindex credits. One credit is consumed for each image when its first paid visual-tag or embedding request is dispatched; an image that fails before any provider request returns its reservation.</p>}
      {job?.status === 'failed' && <p className="form-error" role="alert">The job stopped. Safe error code: {job.error_code ?? 'image_task_failed'}. Refresh and preview again.</p>}
      {!!status.blockers.length && <div className="tenant-image-prerequisites"><h3>Setup required</h3><ul>{status.blockers.map((blocker) => <li key={blocker.code}>{blocker.message}</li>)}</ul></div>}
      {(!status.gis_connection.connected || !status.catalog_image_tool_approved) && <button className="secondary-button" type="button" onClick={onOpenMcp}>Open GIS MCP connection settings</button>}
      {actionError && <p className="form-error" role="alert">{actionError}</p>}
      <div className="tenant-image-actions">
        <button className="primary-button" type="button" disabled={!status.can_preview || busyAction || running}
          onClick={() => void runJobAction('/product-image-reindex/preview')}>{busyAction && !job ? 'Working…' : stalePreview ? 'Refresh preview' : 'Preview catalogue'}</button>
        <button className="primary-button" type="button" disabled={!status.can_start || busyAction}
          onClick={() => job && void runJobAction(`/product-image-reindex/jobs/${job.id}/start`)}>{busyAction && job?.status === 'ready' ? 'Starting…' : 'Start reindex'}</button>
      </div>
      <p className="form-footnote">Your GIS connection: {status.gis_connection.connected ? 'connected' : 'not connected'} · Catalog image listing approval: {status.catalog_image_tool_approved ? 'approved' : 'not approved'}</p>

      <section className="tenant-image-history" aria-labelledby="tenant-image-history-title">
        <div className="tenant-image-history-heading">
          <div><h3 id="tenant-image-history-title">Reindex history</h3><p>See who requested and started each job, when it ran, and which products were processed.</p></div>
          <button className="secondary-button" type="button" onClick={() => void loadHistory(0)} disabled={loadingHistory}>{loadingHistory ? 'Refreshing…' : 'Refresh history'}</button>
        </div>
        {historyError && <p className="form-error" role="alert">{historyError}</p>}
        {loadingHistory && !history && <p className="tenant-image-loading"><LoaderCircle className="spin" size={15} /> Loading reindex history…</p>}
        {history && history.items.length === 0 && <p className="tenant-image-history-empty">No reindex history yet. Preview and reindex jobs will appear here.</p>}
        {!!history?.items.length && <>
          <div className="tenant-image-history-table-wrap">
            <table className="tenant-image-history-table">
              <thead><tr><th>Requested / started</th><th>People</th><th>Job</th><th>Products scanned</th><th>Images tagged / embedded</th><th>Failed</th><th>Models</th><th>Products</th></tr></thead>
              <tbody>{history.items.map((entry) => <Fragment key={entry.id}>
                <tr>
                  <td><small>Requested {formatDateTime(entry.created_at)}</small><small>Started {formatDateTime(entry.started_at)}</small>{entry.finished_at && <small>Finished {formatDateTime(entry.finished_at)}</small>}</td>
                  <td><small>Requested by {entry.created_by_email ?? 'Unknown'}</small><small>Started by {entry.started_by_email ?? '—'}</small></td>
                  <td><span className={`tenant-image-history-status ${entry.status}`}>{entry.status.replaceAll('_', ' ')}</span>{entry.error_code && <small className="tenant-image-history-error">{entry.error_code}</small>}</td>
                  <td>{formatCredits(entry.scanned_products)}</td>
                  <td>{formatCredits(entry.completed_images)} / {formatCredits(entry.eligible_images)}</td>
                  <td>{formatCredits(entry.failed_images)}</td>
                  <td className="tenant-image-history-model"><small>Embedding: {entry.embedding_model}</small><small>Tags: {entry.tag_model_id ?? 'not configured'}</small></td>
                  <td><button className="tenant-image-history-view" type="button" aria-expanded={expandedJobId === entry.id} onClick={() => {
                    if (expandedJobId === entry.id) { setExpandedJobId(null); setJobItems(null); setItemsError(''); }
                    else { setExpandedJobId(entry.id); setJobItems(null); void loadJobItems(entry.id); }
                  }}>{expandedJobId === entry.id ? 'Hide products' : 'View products'}</button></td>
                </tr>
                {expandedJobId === entry.id && <tr className="tenant-image-history-detail"><td colSpan={8}>
                  <div className="tenant-image-history-products-heading"><b>Products in this job {jobItems?.total ? `(${formatCredits(jobItems.total)})` : ''}</b><span>SKU and result for each catalog image item</span></div>
                  {loadingItems && <p className="tenant-image-loading"><LoaderCircle className="spin" size={15} /> Loading products…</p>}
                  {itemsError && <p className="form-error" role="alert">{itemsError}</p>}
                  {!loadingItems && jobItems?.items.length === 0 && <p className="tenant-image-history-empty">No product image items were recorded for this job.</p>}
                  {!!jobItems?.items.length && <>
                    <ul className="tenant-image-history-products">{jobItems.items.map((item) => {
                      const visualTags = [item.visual_tags?.item_types, item.visual_tags?.visible_colors, item.visual_tags?.stone_shapes,
                        item.visual_tags?.design_features, item.visual_tags?.search_tags].flat().filter((tag): tag is string => typeof tag === 'string');
                      return <li key={item.product_id}>
                      <span><b>{item.product_name || item.sku || 'Unnamed product'}</b><small>{item.sku ? `SKU ${item.sku} · ` : ''}ID {item.product_id}</small></span>
                      <span className={`tenant-image-history-status ${item.status}`}>{item.status}</span>
                      {!!visualTags.length && <small>AI visual tags: {visualTags.join(', ')}</small>}
                      {item.error_code && <small className="tenant-image-history-error">{item.error_code}</small>}
                    </li>})}</ul>
                    <div className="tenant-image-history-pagination">
                      <span>Showing {jobItems.offset + 1}–{Math.min(jobItems.offset + jobItems.items.length, Number(jobItems.total))} of {formatCredits(jobItems.total)}</span>
                      <div>
                        <button type="button" disabled={loadingItems || jobItems.offset === 0} onClick={() => void loadJobItems(entry.id, Math.max(0, jobItems.offset - jobItems.limit))}>Previous</button>
                        <button type="button" disabled={loadingItems || jobItems.offset + jobItems.limit >= Number(jobItems.total)} onClick={() => void loadJobItems(entry.id, jobItems.offset + jobItems.limit)}>Next</button>
                      </div>
                    </div>
                  </>}
                </td></tr>}
              </Fragment>)}</tbody>
            </table>
          </div>
          <div className="tenant-image-history-pagination">
            <span>Page {historyPage} of {historyPages} · {formatCredits(history.total)} jobs</span>
            <div>
              <button type="button" disabled={loadingHistory || historyOffset === 0} onClick={() => void loadHistory(Math.max(0, historyOffset - 10))}>Previous</button>
              <button type="button" disabled={loadingHistory || historyOffset + 10 >= historyTotal} onClick={() => void loadHistory(historyOffset + 10)}>Next</button>
            </div>
          </div>
        </>}
      </section>
    </>}
  </section>;
}

export default function TenantMcpPortal() {
  const [session, setSession] = useState<TenantSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [section, setSection] = useState<'mcp' | 'images'>('mcp');

  const handleTenantSessionExpired = useCallback(() => {
    setSession(null); setSection('mcp');
    setError('Your tenant session is no longer available. Sign in again using this same address; localhost and 127.0.0.1 use separate sessions.');
  }, []);

  async function loadSession() {
    setLoading(true);
    try {
      const result = await requestApi<TenantSession>('/api/tenant', '/auth/session');
      setSession(result.success ? result.data ?? null : null);
      if (!result.success && result.error !== 'unauthorized') setError(result.message ?? 'Tenant session could not be checked.');
    } catch { setError('FaroAI could not be reached.'); }
    finally { setLoading(false); }
  }

  useEffect(() => { void loadSession(); }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = await requestApi<TenantSession>('/api/tenant', '/auth/login', {
        method: 'POST', body: JSON.stringify({ email, password }),
      });
      if (!result.success || !result.data) { setError(result.message ?? 'Sign in failed.'); return; }
      const verified = await requestApi<TenantSession>('/api/tenant', '/auth/session');
      if (!verified.success || !verified.data) {
        setSession(null);
        setError('Sign-in was accepted, but this browser did not send the tenant session cookie. Stay on one address (localhost or 127.0.0.1) and sign in again.');
        return;
      }
      setSession(verified.data); setPassword('');
    } catch { setError('Tenant sign-in is temporarily unavailable.'); }
    finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true); setError('');
    try {
      const result = await requestApi('/api/tenant', '/auth/logout', { method: 'POST', body: '{}' });
      if (!result.success) { setError(result.message ?? 'Sign out failed.'); return; }
      setSession(null); setNotice('You have signed out.');
    } catch { setError('Sign out failed.'); }
    finally { setBusy(false); }
  }

  if (loading) return <main className="admin-loading"><LoaderCircle className="spin" /> Loading tenant workspace…</main>;
  if (!session) return <main className="login-shell">
    <div className="login-card">
      <div className="login-mark"><Sparkles size={20} /></div><p className="eyebrow">FAROAI TENANT</p>
      <h1>Sign in to your workspace</h1>
      <p className="login-intro">Manage MCP connections and application access for your tenant. Ask your platform administrator for an account.</p>
      <form className="login-form" onSubmit={login}>
        <label>Email address<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        <button className="primary-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      <a className="back-home" href="/">Back to AI discovery</a>
    </div>
  </main>;

  const tenant = { ...session.tenant, available_credits: 0, used_credits: 0,
    available_reindex_credits: 0, reserved_reindex_credits: 0, used_reindex_credits: 0 };
  return <main className="admin-main tenant-mcp-main">
    <header className="admin-topbar"><div><span className="crumb">FaroAI</span><span className="crumb-sep">/</span><span>Tenant workspace</span></div>
      <button className="secondary-button" type="button" onClick={() => void logout()} disabled={busy}><LogOut size={15} /> Sign out</button>
    </header>
    <div className="admin-content">
      <div className="page-heading"><div><p className="eyebrow">TENANT WORKSPACE</p><h1>{tenant.name}</h1><p>{section === 'mcp' ? 'Configure the MCP endpoints and tool permissions used by this tenant.' : 'Review image indexing readiness and this tenant’s separate reindex credits.'}</p></div><span className="status-pill active"><ShieldCheck size={13} /> Signed in as {session.email}</span></div>
      {error && <p className="admin-alert" role="alert">{error}</p>}
      <nav className="tenant-workspace-menu" aria-label="Tenant workspace menu">
        <button type="button" className={section === 'mcp' ? 'selected' : ''} aria-current={section === 'mcp' ? 'page' : undefined} onClick={() => setSection('mcp')}><ShieldCheck size={15} /> MCP connections</button>
        <button type="button" className={section === 'images' ? 'selected' : ''} aria-current={section === 'images' ? 'page' : undefined} onClick={() => setSection('images')}><Image size={15} /> Product image reindex</button>
      </nav>
      {section === 'mcp' ? <>
        <section className="panel"><div className="panel-title"><h2>Your MCP connections</h2></div>
          <McpConnections tenants={[tenant]} apiBase="/api/tenant" />
        </section>
        <FaroAIApiCredentials />
      </> : <ProductImageReindex onOpenMcp={() => setSection('mcp')} onSessionExpired={handleTenantSessionExpired} />}
    </div>
  </main>;
}
