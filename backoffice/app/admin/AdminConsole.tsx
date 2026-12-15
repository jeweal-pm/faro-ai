'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Activity, Boxes, BrainCircuit, Building2, Check, ChevronRight, CircleDollarSign, Database, KeyRound, LoaderCircle, LogIn, LogOut, MessageSquareText, Plus, Settings2, ShieldCheck, Sparkles, Workflow, X } from 'lucide-react';

type ApiResult<T> = { success: boolean; data?: T; error?: string; message?: string };
type Tenant = { id: string; name: string; status: string; available_credits: number; used_credits: number; available_reindex_credits: number; reserved_reindex_credits: number; used_reindex_credits: number };
type TenantMcpAdminUser = { id: string; email: string; status: 'active' | 'disabled'; created_at: string; updated_at: string; last_login_at: string | null };
type Provider = { id: string; provider: string; name: string; endpoint_url: string; enabled: boolean; secret_hint: string | null; max_input_usd_per_million_tokens: number; max_output_usd_per_million_tokens: number; max_embedding_input_usd_per_million_tokens: number; max_image_usd_per_image: number; max_product_image_tag_input_usd_per_million_tokens: number; max_product_image_tag_output_usd_per_million_tokens: number; discovered_model_count: number; eligible_model_count: number; models_synced_at: string | null; jev_eligible: boolean };
type Job = { id: string; status: string; total_documents: number; completed_documents: number; collection_name: string; embedding_model: string; job_kind?: string; error_code: string | null };
type AuditEvent = { id: string; actor_email: string | null; action: string; resource_type: string; created_at: string; tenant_id: string | null };
type McpIntegration = 'gis' | 'gms' | 'erp' | 'custom';
type McpConnection = {
  id: string; integration_key: McpIntegration; display_name: string; endpoint_url: string; auth_method: 'bearer' | 'x-api-key'; enabled: boolean;
  connection_status: 'untested' | 'connected' | 'error'; discovered_tools: string[]; allowed_tools: string[];
  secret_hint: string | null; last_checked_at: string | null; last_error_code: string | null;
};
export type Section = 'overview' | 'tenants' | 'providers' | 'routing' | 'skills' | 'knowledge' | 'mcp' | 'learning' | 'audit' | 'settings' | 'debug' | 'suggestions' | 'prompt-mapping';

async function adminApi<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  return await requestApi<T>('/api/admin', path, init);
}

export async function requestApi<T>(apiBase: '/api/admin' | '/api/tenant', path: string, init?: RequestInit): Promise<ApiResult<T>> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('content-type', 'application/json');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && typeof document !== 'undefined') {
    const csrfNames = apiBase === '/api/admin' ? ['__Host-faroai_admin_csrf=', 'faroai_admin_csrf='] : ['__Host-faroai_tenant_csrf=', 'faroai_tenant_csrf='];
    const csrf = document.cookie.split('; ').find((part) => csrfNames.some((name) => part.startsWith(name)))?.split('=').slice(1).join('=');
    if (csrf) headers.set('x-csrf-token', decodeURIComponent(csrf));
  }
  const response = await fetch(`${apiBase}${path}`, { ...init, method, headers, credentials: 'same-origin', cache: 'no-store' });
  return await response.json() as ApiResult<T>;
}

export default function AdminConsole({ section }: { section: Section }) {
  const [identity, setIdentity] = useState<{ email: string } | null>(null);
  const [authConfig, setAuthConfig] = useState<{ oidc_enabled: boolean; local_enabled: boolean; oidc_label: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [routingTenantId, setRoutingTenantId] = useState('');
  const [eligibleModelCount, setEligibleModelCount] = useState(0);
  const [maxEstimatedRequestCost, setMaxEstimatedRequestCost] = useState('');
  const [maxInputTokens, setMaxInputTokens] = useState('8192');
  const [maxImagesPerRequest, setMaxImagesPerRequest] = useState('0');
  const [routingLoading, setRoutingLoading] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [tenantName, setTenantName] = useState('');
  const [managedTenantId, setManagedTenantId] = useState('');
  const [tenantEditName, setTenantEditName] = useState('');
  const [tenantEditStatus, setTenantEditStatus] = useState<'active' | 'suspended'>('active');
  const [tenantAdminUsers, setTenantAdminUsers] = useState<TenantMcpAdminUser[]>([]);
  const [tenantLoginEmail, setTenantLoginEmail] = useState('');
  const [tenantLoginPassword, setTenantLoginPassword] = useState('');
  const [tenantUsersLoading, setTenantUsersLoading] = useState(false);
  const [creditAmounts, setCreditAmounts] = useState<Record<string, string>>({});
  const [reindexCreditAmounts, setReindexCreditAmounts] = useState<Record<string, string>>({});
  const [reindexCreditReasons, setReindexCreditReasons] = useState<Record<string, string>>({});
  const reindexCreditIdempotencyKeys = useRef<Record<string, string>>({});
  const [providerDraft, setProviderDraft] = useState({ provider: 'openrouter', name: '', endpoint_url: 'https://openrouter.ai/api/v1', secret: '', max_input_usd_per_million_tokens: '', max_output_usd_per_million_tokens: '', max_embedding_input_usd_per_million_tokens: '0', max_image_usd_per_image: '0', max_product_image_tag_input_usd_per_million_tokens: '0', max_product_image_tag_output_usd_per_million_tokens: '0' });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const config = await adminApi<{ oidc_enabled: boolean; local_enabled: boolean; oidc_label: string | null }>('/auth/config');
      setAuthConfig(config.data ?? null);
      const session = await adminApi<{ email: string }>('/auth/session');
      if (!session.success) { setIdentity(null); setLoading(false); return; }
      setIdentity(session.data ?? null);
      const [tenantData, providerData, auditData] = await Promise.all([
        adminApi<{ items: Tenant[] }>('/tenants?limit=50'),
        adminApi<{ items: Provider[] }>('/providers'),
        adminApi<{ items: AuditEvent[] }>('/audit-events?limit=12'),
      ]);
      setTenants(tenantData.data?.items ?? []);
      setRoutingTenantId((current) => current || tenantData.data?.items?.[0]?.id || '');
      setProviders(providerData.data?.items ?? []);
      setAudit(auditData.data?.items ?? []);
    } catch { setError('FaroAI could not be reached. Check that the API and database are running.'); }
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => { setError(''); setNotice(''); }, [section]);
  useEffect(() => {
    if (section !== 'knowledge' || !tenants[0]) return;
    void adminApi<{ items: Job[] }>(`/tenants/${tenants[0].id}/embedding/jobs?limit=30`).then((result) => setJobs(result.data?.items ?? [])).catch(() => setJobs([]));
  }, [section, tenants]);
  useEffect(() => {
    if (section !== 'routing' || !routingTenantId) return;
    let active = true;
    setRoutingLoading(true);
    setError('');
    void adminApi<{ eligible_model_count: number; spending_policy: { max_estimated_cost_per_request_usd: number | null; max_input_tokens: number; max_images_per_request: number } }>(`/tenants/${routingTenantId}/model-candidates`)
      .then((result) => {
        if (!active) return;
        setEligibleModelCount(result.data?.eligible_model_count ?? 0);
        setMaxEstimatedRequestCost(result.data?.spending_policy.max_estimated_cost_per_request_usd?.toString() ?? '');
        setMaxInputTokens(String(result.data?.spending_policy.max_input_tokens ?? 8192));
        setMaxImagesPerRequest(String(result.data?.spending_policy.max_images_per_request ?? 0));
        if (!result.success) setError(result.message ?? 'Model candidates could not be loaded.');
      })
      .catch(() => { if (active) setError('Model candidates could not be loaded.'); })
      .finally(() => { if (active) setRoutingLoading(false); });
    return () => { active = false; };
  }, [section, routingTenantId]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('');
    const formData = new FormData(event.currentTarget);
    const submittedEmail = String(formData.get('email') ?? '').trim();
    const submittedPassword = String(formData.get('password') ?? '');
    if (!submittedEmail || !submittedPassword) {
      setSaving(false); setError('Enter your email and password.'); return;
    }
    const result = await adminApi<{ email: string }>('/auth/local/login', { method: 'POST', body: JSON.stringify({ email: submittedEmail, password: submittedPassword }) });
    setSaving(false);
    if (!result.success) { setError(result.message ?? 'Sign in failed.'); return; }
    setPassword(''); await load();
  }

  async function createTenant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true);
    const result = await adminApi<Tenant>('/tenants', { method: 'POST', body: JSON.stringify({ name: tenantName }) });
    setSaving(false);
    if (!result.success) { setError(result.message ?? 'Tenant could not be created.'); return; }
    setTenantName(''); setManagedTenantId(result.data?.id ?? ''); await load();
  }

  async function manageTenant(tenant: Tenant) {
    setManagedTenantId(tenant.id); setTenantEditName(tenant.name); setTenantEditStatus(tenant.status as 'active' | 'suspended');
    setTenantUsersLoading(true); setTenantAdminUsers([]); setError('');
    const result = await adminApi<{ items: TenantMcpAdminUser[] }>(`/tenants/${tenant.id}/mcp-admin-users`);
    setTenantUsersLoading(false);
    if (!result.success) { setError(result.message ?? 'Tenant login accounts could not be loaded.'); return; }
    setTenantAdminUsers(result.data?.items ?? []);
  }

  async function saveTenantDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!managedTenantId) return;
    setSaving(true);
    const result = await adminApi<Tenant>(`/tenants/${managedTenantId}`, { method: 'PATCH', body: JSON.stringify({ name: tenantEditName, status: tenantEditStatus }) });
    setSaving(false);
    if (!result.success) { setError(result.message ?? 'Tenant settings could not be saved.'); return; }
    setNotice('Tenant settings saved.'); await load();
  }

  async function saveTenantLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!managedTenantId) return;
    setSaving(true);
    const result = await adminApi<TenantMcpAdminUser>(`/tenants/${managedTenantId}/mcp-admin-users`, {
      method: 'POST', body: JSON.stringify({ email: tenantLoginEmail, password: tenantLoginPassword }),
    });
    setSaving(false);
    if (!result.success || !result.data) { setError(result.message ?? 'Tenant login could not be saved.'); return; }
    setTenantLoginPassword(''); setTenantAdminUsers((current) => {
      const rest = current.filter((user) => user.id !== result.data!.id);
      return [...rest, result.data!].sort((a, b) => a.email.localeCompare(b.email));
    });
    setNotice('Tenant login saved. Share the password securely; FaroAI will not show it again.');
  }

  async function setTenantUserStatus(user: TenantMcpAdminUser, status: 'active' | 'disabled') {
    if (!managedTenantId) return;
    setSaving(true);
    const result = await adminApi<TenantMcpAdminUser>(`/tenants/${managedTenantId}/mcp-admin-users/${user.id}`, {
      method: 'PATCH', body: JSON.stringify({ status }),
    });
    setSaving(false);
    if (!result.success || !result.data) { setError(result.message ?? 'Tenant login status could not be updated.'); return; }
    setTenantAdminUsers((current) => current.map((item) => item.id === result.data!.id ? result.data! : item));
  }

  async function grantCredits(event: FormEvent<HTMLFormElement>, tenantId: string) {
    event.preventDefault(); setSaving(true);
    const amount = Number(creditAmounts[tenantId]);
    const result = await adminApi(`/tenants/${tenantId}/credits`, { method: 'POST', body: JSON.stringify({ amount, entry_type: amount > 0 ? 'grant' : 'adjustment', reason: 'Platform admin credit adjustment' }) });
    setSaving(false);
    if (!result.success) { setError(result.message ?? 'Credits could not be adjusted.'); return; }
    setCreditAmounts({ ...creditAmounts, [tenantId]: '' }); await load();
  }

  async function grantReindexCredits(event: FormEvent<HTMLFormElement>, tenantId: string) {
    event.preventDefault(); setSaving(true); setError('');
    const amount = Number(reindexCreditAmounts[tenantId]);
    const reason = reindexCreditReasons[tenantId]?.trim() ?? '';
    const idempotencyKey = reindexCreditIdempotencyKeys.current[tenantId] ?? crypto.randomUUID();
    reindexCreditIdempotencyKeys.current[tenantId] = idempotencyKey;
    let result: ApiResult<unknown>;
    try {
      result = await adminApi(`/tenants/${tenantId}/reindex-credits`, { method: 'POST', body: JSON.stringify({
        amount,
        entry_type: amount > 0 ? 'grant' : 'adjustment',
        reason,
        idempotency_key: idempotencyKey,
      }) });
    } catch {
      setSaving(false); setError('The reindex credit allocation could not be confirmed. Retry the same form to safely reuse its request key.'); return;
    }
    setSaving(false);
    if (!result.success) { setError(result.message ?? 'Reindex credits could not be adjusted.'); return; }
    delete reindexCreditIdempotencyKeys.current[tenantId];
    setReindexCreditAmounts({ ...reindexCreditAmounts, [tenantId]: '' });
    setReindexCreditReasons({ ...reindexCreditReasons, [tenantId]: '' });
    await load();
  }

  async function addProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('');
    const result = await adminApi<{ id: string }>('/providers', { method: 'POST', body: JSON.stringify({
      ...providerDraft,
      max_input_usd_per_million_tokens: Number(providerDraft.max_input_usd_per_million_tokens),
      max_output_usd_per_million_tokens: Number(providerDraft.max_output_usd_per_million_tokens),
      max_embedding_input_usd_per_million_tokens: Number(providerDraft.max_embedding_input_usd_per_million_tokens),
      max_image_usd_per_image: Number(providerDraft.max_image_usd_per_image),
      max_product_image_tag_input_usd_per_million_tokens: Number(providerDraft.max_product_image_tag_input_usd_per_million_tokens),
      max_product_image_tag_output_usd_per_million_tokens: Number(providerDraft.max_product_image_tag_output_usd_per_million_tokens),
      enabled: true,
    }) });
    if (!result.success || !result.data?.id) { setSaving(false); setError(result.message ?? 'Provider could not be saved.'); return; }
    const discovery = await adminApi<{ count: number; eligible_count: number }>(`/providers/${result.data.id}/models/discover`, { method: 'POST', body: '{}' });
    setSaving(false);
    setProviderDraft({ ...providerDraft, name: '', secret: '' });
    await load();
    if (discovery.success) setNotice(`Provider saved. ${discovery.data?.eligible_count ?? 0} models currently fit this connection's price limits.`);
    else setError(`Provider saved, but its model catalog could not be synced: ${discovery.message ?? 'check the connection and try again.'}`);
  }

  async function saveModelCandidates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requestCost = maxEstimatedRequestCost.trim() ? Number(maxEstimatedRequestCost) : null;
    const inputTokenLimit = Number(maxInputTokens);
    const imageLimit = Number(maxImagesPerRequest);
    if ((requestCost !== null && (!Number.isFinite(requestCost) || requestCost < 0 || requestCost > 100))
        || !Number.isInteger(inputTokenLimit) || inputTokenLimit < 128 || inputTokenLimit > 128000
        || !Number.isInteger(imageLimit) || imageLimit < 0 || imageLimit > 16) {
      setError('Enter a non-negative cost ceiling up to $100, an input budget from 128 to 128,000 tokens, and an image limit from 0 to 16.');
      return;
    }
    setSaving(true); setError(''); setNotice('');
    const result = await adminApi(`/tenants/${routingTenantId}/model-candidates`, {
      method: 'PUT', body: JSON.stringify({
        max_estimated_cost_per_request_usd: requestCost, max_input_tokens: inputTokenLimit,
        max_images_per_request: imageLimit,
      }),
    });
    setSaving(false);
    if (!result.success) { setError(result.message ?? 'Model routing policy could not be saved.'); return; }
    setNotice('Routing policy saved. Jev selects from models that fit each provider connectionâ€™s price limits.');
  }

  async function logout() {
    await adminApi('/auth/logout', { method: 'POST', body: '{}' });
    setIdentity(null);
  }

  if (loading) return <main className="admin-loading"><LoaderCircle className="spin" /> Loading FaroAI platformâ€¦</main>;
  if (!identity) return <main className="login-shell">
    <div className="login-card"><div className="login-mark"><Sparkles size={20} /></div><p className="eyebrow">FAROAI PLATFORM</p><h1>Welcome back</h1><p className="login-intro">Sign in to manage tenants, model access, and knowledge operations.</p>
      {authConfig?.oidc_enabled && <a className="oidc-button" href="/api/admin/auth/oidc/start"><ShieldCheck size={17} /> Continue with {authConfig.oidc_label ?? 'single sign-on'}</a>}
      {authConfig?.oidc_enabled && authConfig.local_enabled && <div className="login-divider"><span>or use break-glass login</span></div>}
      {authConfig?.local_enabled && <form className="login-form" onSubmit={login}>
        <label>Email address<input name="email" autoComplete="username" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <label>Password<input name="password" autoComplete="current-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        <button className="primary-button" disabled={saving}>{saving ? 'Signing inâ€¦' : 'Sign in'}</button>
      </form>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!authConfig?.oidc_enabled && !authConfig?.local_enabled && <p className="form-error">Backoffice login is disabled by deployment configuration.</p>}
      <a className="back-home" href="/">Back to AI discovery</a>
    </div>
  </main>;

  const nav: Array<{ id: Section; label: string; icon: typeof Activity }> = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'tenants', label: 'Tenants & credits', icon: Building2 },
    { id: 'providers', label: 'AI providers', icon: BrainCircuit },
    { id: 'routing', label: 'Jev model routing', icon: Workflow },
    { id: 'skills', label: 'Base Skills', icon: Sparkles },
    { id: 'knowledge', label: 'Knowledge & jobs', icon: Database },
    { id: 'mcp', label: 'MCP connections', icon: Boxes },
    { id: 'suggestions', label: 'Suggestion management', icon: MessageSquareText },
    { id: 'prompt-mapping', label: 'Prompt mapping', icon: Workflow },
    { id: 'debug', label: 'Tenant Debug', icon: KeyRound },
    { id: 'learning', label: 'Learning & training', icon: Sparkles },
    { id: 'audit', label: 'Audit trail', icon: ShieldCheck },
    { id: 'settings', label: 'Runtime settings', icon: Settings2 },
  ];

  return <div className="admin-shell">
    <aside className="admin-sidebar">
      <a href="/" className="admin-brand"><span className="brand-glyph"><Sparkles size={16} /></span><span>faro<span className="brand-ai">ai</span><small>PLATFORM</small></span></a>
      <div className="nav-caption">WORKSPACE</div>
      <nav>{nav.map((item) => { const Icon = item.icon; const href = item.id === 'overview' ? '/admin' : `/admin/${item.id}`; return <Link key={item.id} href={href} aria-current={section === item.id ? 'page' : undefined} className={`nav-item ${section === item.id ? 'active' : ''}`}><Icon size={17} /><span>{item.label}</span>{section === item.id && <ChevronRight size={14} className="nav-chevron" />}</Link>; })}</nav>
      <div className="sidebar-bottom"><div className="admin-user"><span className="avatar">{identity.email[0]?.toUpperCase()}</span><span className="user-label"><b>{identity.email}</b><small>Platform administrator</small></span></div><button className="logout-button" onClick={logout} aria-label="Sign out"><LogOut size={16} /></button></div>
    </aside>
    <main className="admin-main">
      <header className="admin-topbar"><div><span className="crumb">FaroAI</span><span className="crumb-sep">/</span><span>{nav.find((item) => item.id === section)?.label}</span></div><a href="/" className="discovery-link"><Sparkles size={15} /> Open AI discovery</a></header>
      <div className="admin-content">
        {error && <p className="admin-alert" role="alert">{error}</p>}
        {notice && <p className="admin-notice" role="status">{notice}</p>}
        {section === 'overview' && <>
          <div className="page-heading"><div><p className="eyebrow">PLATFORM CONTROL</p><h1>Good to see you</h1><p>Hereâ€™s the current view of FaroAI operations.</p></div><span className="live-pill"><i /> Control plane active</span></div>
          <div className="stat-grid"><Stat icon={Building2} label="Active tenants" value={tenants.filter((tenant) => tenant.status === 'active').length} sub={`${tenants.length} total accounts`} /><Stat icon={CircleDollarSign} label="Available credits" value={tenants.reduce((sum, tenant) => sum + Number(tenant.available_credits), 0).toLocaleString()} sub="model request units" /><Stat icon={KeyRound} label="Provider connections" value={providers.filter((provider) => provider.enabled).length} sub={`${providers.length} configured`} /><Stat icon={Workflow} label="Embedding jobs" value={jobs.filter((job) => job.status === 'processing' || job.status === 'queued').length} sub="active across tenants" /></div>
          <div className="content-grid"><section className="panel"><PanelTitle title="Tenant activity" action="Manage tenants" href="/admin/tenants" />{tenants.slice(0, 5).map((tenant) => <div className="tenant-row" key={tenant.id}><span className="tenant-avatar">{tenant.name.slice(0, 1).toUpperCase()}</span><div className="tenant-name"><b>{tenant.name}</b><small>{tenant.id.slice(0, 8)}â€¦</small></div><span className={`status-pill ${tenant.status}`}>{tenant.status}</span><strong className="credit-value">{Number(tenant.available_credits).toLocaleString()} <small>credits</small></strong></div>)}{tenants.length === 0 && <Empty text="No tenants yet. Create the first tenant to get started." />}</section>
            <section className="panel"><PanelTitle title="Recent platform changes" action="View audit" href="/admin/audit" />{audit.slice(0, 6).map((event) => <div className="audit-row" key={event.id}><span className="audit-icon"><Check size={13} /></span><div><b>{event.action.replaceAll('.', ' ')}</b><small>{event.actor_email ?? 'System'} Â· {new Date(event.created_at).toLocaleString()}</small></div></div>)}{audit.length === 0 && <Empty text="Platform actions will appear here." />}</section></div>
        </>}
        {section === 'tenants' && <><PageTitle eyebrow="CUSTOMER ACCOUNTS" title="Tenant management" description="Manage tenant status, credits, tenant MCP logins, and configuration access." />
          <section className="panel"><PanelTitle title="Tenant accounts" /><form className="inline-create" onSubmit={createTenant}><input value={tenantName} onChange={(event) => setTenantName(event.target.value)} placeholder="New tenant name" aria-label="New tenant name" required /><button className="primary-button compact" disabled={saving}><Plus size={15} /> Add tenant</button></form>
            <div className="table-wrap"><table><thead><tr><th>Tenant</th><th>Status</th><th>Available</th><th>Used</th><th>Grant / adjust credits</th><th>Access</th></tr></thead><tbody>{tenants.map((tenant) => <tr key={tenant.id}><td><b>{tenant.name}</b><small>{tenant.id}</small></td><td><span className={`status-pill ${tenant.status}`}>{tenant.status}</span></td><td>{Number(tenant.available_credits).toLocaleString()}</td><td>{Number(tenant.used_credits).toLocaleString()}</td><td><form className="credit-form" onSubmit={(event) => grantCredits(event, tenant.id)}><input type="number" aria-label={`Credits for ${tenant.name}`} value={creditAmounts[tenant.id] ?? ''} onChange={(event) => setCreditAmounts({ ...creditAmounts, [tenant.id]: event.target.value })} placeholder="+500 / -50" required /><button className="soft-button" disabled={saving}>Apply</button></form></td><td><button className="soft-button" type="button" onClick={() => void manageTenant(tenant)}>Manage</button></td></tr>)}</tbody></table></div>
          </section>
          <section className="panel"><PanelTitle title="Product image reindex credits" /><p className="form-footnote">Separate from model request credits. The reindex worker will reserve units and consume one credit for each catalog image submitted to embedding, including local models and retries that make a new call.</p>
            <div className="table-wrap"><table><thead><tr><th>Tenant</th><th>Available</th><th>Reserved</th><th>Used</th><th>Grant / adjust reindex credits</th></tr></thead><tbody>{tenants.map((tenant) => <tr key={tenant.id}><td><b>{tenant.name}</b><small>{tenant.id}</small></td><td>{Number(tenant.available_reindex_credits).toLocaleString()}</td><td>{Number(tenant.reserved_reindex_credits).toLocaleString()}</td><td>{Number(tenant.used_reindex_credits).toLocaleString()}</td><td><form className="credit-form" onSubmit={(event) => grantReindexCredits(event, tenant.id)}><input type="number" aria-label={`Reindex credits for ${tenant.name}`} value={reindexCreditAmounts[tenant.id] ?? ''} onChange={(event) => { delete reindexCreditIdempotencyKeys.current[tenant.id]; setReindexCreditAmounts({ ...reindexCreditAmounts, [tenant.id]: event.target.value }); }} placeholder="+500 / -50" required /><input aria-label={`Reason for ${tenant.name} reindex credit adjustment`} value={reindexCreditReasons[tenant.id] ?? ''} onChange={(event) => { delete reindexCreditIdempotencyKeys.current[tenant.id]; setReindexCreditReasons({ ...reindexCreditReasons, [tenant.id]: event.target.value }); }} placeholder="Reason (required)" minLength={3} maxLength={500} required /><button className="soft-button" disabled={saving}>Apply</button></form></td></tr>)}</tbody></table></div>
          </section>
          {managedTenantId && tenants.find((tenant) => tenant.id === managedTenantId) && <section className="panel tenant-access-panel">
            <PanelTitle title={`Manage ${tenants.find((tenant) => tenant.id === managedTenantId)?.name}`} />
            <form className="provider-form" onSubmit={saveTenantDetails}>
              <label>Tenant name<input value={tenantEditName} onChange={(event) => setTenantEditName(event.target.value)} required maxLength={120} /></label>
              <label>Tenant status<select value={tenantEditStatus} onChange={(event) => setTenantEditStatus(event.target.value as 'active' | 'suspended')}><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
              <button className="primary-button compact" disabled={saving}>Save tenant</button>
            </form>
            <p className="form-footnote">Suspending a tenant blocks tenant MCP logins and FaroAI requests for the tenant. Re-activating it restores access; it does not change saved MCP tools.</p>
            <div className="tenant-admin-user-list"><h3>Tenant MCP login accounts</h3>{tenantUsersLoading ? <p role="status">Loading accounts…</p> : tenantAdminUsers.length === 0 ? <p className="form-footnote">No tenant login accounts yet.</p> : tenantAdminUsers.map((user) => <div className="tenant-admin-user-row" key={user.id}><div><b>{user.email}</b><small>{user.last_login_at ? `Last login ${new Date(user.last_login_at).toLocaleString()}` : 'Never signed in'}</small></div><span className={`status-pill ${user.status}`}>{user.status}</span><button className="soft-button" type="button" disabled={saving} onClick={() => void setTenantUserStatus(user, user.status === 'active' ? 'disabled' : 'active')}>{user.status === 'active' ? 'Disable' : 'Enable'}</button></div>)}
              <form className="tenant-admin-create" onSubmit={saveTenantLogin}><label>Login email<input type="email" value={tenantLoginEmail} onChange={(event) => setTenantLoginEmail(event.target.value)} required /></label><label>{tenantAdminUsers.some((user) => user.email === tenantLoginEmail.toLowerCase()) ? 'New password (resets this account)' : 'Initial password'}<input type="password" minLength={12} autoComplete="new-password" value={tenantLoginPassword} onChange={(event) => setTenantLoginPassword(event.target.value)} required /></label><button className="primary-button compact" disabled={saving}>{tenantAdminUsers.some((user) => user.email === tenantLoginEmail.toLowerCase()) ? 'Create / reset login' : 'Save tenant login'}</button></form>
              <p className="form-footnote">Use at least 12 characters. Passwords are stored as one-way hashes and are never shown again. The tenant signs in at <code>/tenant</code>.</p>
            </div>
          </section>}
        </>}
        {section === 'providers' && <><PageTitle eyebrow="MODEL ACCESS" title="AI providers" description="Set separate limits for chat models, product-embedding text, and image inference. Product embedding limits do not change Jev's chat model eligibility." />
          <div className="provider-grid">{providers.map((provider) => <article className="provider-card" key={provider.id}><div className="provider-head"><span className="provider-icon"><BrainCircuit size={18} /></span><span className={`status-pill ${provider.enabled ? 'active' : 'suspended'}`}>{provider.enabled ? 'enabled' : 'disabled'}</span></div><h3>{provider.name}</h3><p className="provider-kind">{provider.provider}</p><p className="provider-endpoint">{provider.endpoint_url}</p><ProviderPriceLimits provider={provider} onSaved={load} onError={setError} onNotice={setNotice} /><p className="secret-status"><ShieldCheck size={14} /> {provider.secret_hint ? `Credential ${provider.secret_hint}` : 'No credential stored'}</p></article>)}{providers.length === 0 && <Empty text="No provider connections configured yet." />}</div>
          <section className="panel provider-form-panel"><PanelTitle title="Add provider connection" /><form className="provider-form" onSubmit={addProvider}><label>Provider<select value={providerDraft.provider} onChange={(event) => setProviderDraft({ ...providerDraft, provider: event.target.value, endpoint_url: event.target.value === 'openrouter' ? 'https://openrouter.ai/api/v1' : '' })}><option value="openrouter">OpenRouter</option><option value="ollama">Ollama</option><option value="lmstudio">LM Studio</option></select></label><label>Connection name<input value={providerDraft.name} onChange={(event) => setProviderDraft({ ...providerDraft, name: event.target.value })} required /></label><label className="wide-field">API endpoint<input type="url" value={providerDraft.endpoint_url} onChange={(event) => setProviderDraft({ ...providerDraft, endpoint_url: event.target.value })} placeholder="https:// or allowed local model host" required /></label><label className="wide-field">Provider API key<input type="password" value={providerDraft.secret} onChange={(event) => setProviderDraft({ ...providerDraft, secret: event.target.value })} autoComplete="new-password" placeholder="Stored encrypted; never shown again" required={providerDraft.provider === 'openrouter'} /></label><label>Maximum chat input price (USD / 1M tokens)<input type="number" min="0" max="10" step="any" value={providerDraft.max_input_usd_per_million_tokens} onChange={(event) => setProviderDraft({ ...providerDraft, max_input_usd_per_million_tokens: event.target.value })} required /></label><label>Maximum chat output price (USD / 1M tokens)<input type="number" min="0" max="10" step="any" value={providerDraft.max_output_usd_per_million_tokens} onChange={(event) => setProviderDraft({ ...providerDraft, max_output_usd_per_million_tokens: event.target.value })} required /></label><label>Maximum product-embedding text price (USD / 1M tokens)<input type="number" min="0" max="10" step="any" value={providerDraft.max_embedding_input_usd_per_million_tokens} onChange={(event) => setProviderDraft({ ...providerDraft, max_embedding_input_usd_per_million_tokens: event.target.value })} required /></label><label>Maximum image embedding price (USD / image)<input type="number" min="0" max="10" step="any" value={providerDraft.max_image_usd_per_image} onChange={(event) => setProviderDraft({ ...providerDraft, max_image_usd_per_image: event.target.value })} required /></label><label>Maximum product-image tag input price (USD / 1M tokens)<input type="number" min="0" max="10" step="any" value={providerDraft.max_product_image_tag_input_usd_per_million_tokens} onChange={(event) => setProviderDraft({ ...providerDraft, max_product_image_tag_input_usd_per_million_tokens: event.target.value })} required /></label><label>Maximum product-image tag output price (USD / 1M tokens)<input type="number" min="0" max="10" step="any" value={providerDraft.max_product_image_tag_output_usd_per_million_tokens} onChange={(event) => setProviderDraft({ ...providerDraft, max_product_image_tag_output_usd_per_million_tokens: event.target.value })} required /></label><button className="primary-button compact" disabled={saving}>{saving ? 'Saving…' : 'Save provider'}</button></form><p className="form-footnote">Chat input/output limits control Jev model eligibility. Product-image embedding input and image prices have separate limits. Visual tag generation has its own input/output token limits and does not change Jev eligibility. The tag limits default to $0, which keeps paid visual tagging disabled until an administrator sets them.</p></section>
        </>}
        {section === 'routing' && <><PageTitle eyebrow="REQUEST-TIME SELECTION" title="Jev model routing" description="Eligible models are derived from provider connection price limits. Configure only tenant request budgets; Jev selects a model automatically." />
          <section className="panel routing-panel">
            {tenants.length === 0 ? <Empty text="Create a tenant before configuring its model candidates." /> : <>
              <label className="routing-tenant">Tenant<select value={routingTenantId} onChange={(event) => setRoutingTenantId(event.target.value)}>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label>
              {routingLoading ? <div className="empty-state"><LoaderCircle className="spin" size={20} /><p>Loading eligible modelsâ€¦</p></div> : eligibleModelCount === 0 ? <Empty text="No models currently meet the price limits configured on enabled provider connections." /> : <form onSubmit={saveModelCandidates}>
                <div className="routing-summary"><b>{eligibleModelCount} eligible models</b><span>Jev selects automatically from the synced models that pass each provider connectionâ€™s input/output price limits. Free and unknown-price models are excluded.</span></div>
                <div className="routing-budget-grid">
                  <label>Maximum estimated request cost (USD)<input type="number" min="0" max="100" step="any" value={maxEstimatedRequestCost} onChange={(event) => setMaxEstimatedRequestCost(event.target.value)} placeholder="No ceiling" /></label>
                  <label>Maximum input-token budget<input type="number" min="128" max="128000" step="1" value={maxInputTokens} onChange={(event) => setMaxInputTokens(event.target.value)} required /></label>
                  <label>Maximum billed images per request<input type="number" min="0" max="16" step="1" value={maxImagesPerRequest} onChange={(event) => setMaxImagesPerRequest(event.target.value)} required /></label>
                </div>
                <p className="form-footnote">The request estimate uses token rates, per-image rates, and the configured request limits. This request spending policy applies across the tenantâ€™s eligible providers and is independent of each provider connectionâ€™s model price limits.</p>
                <p className="form-footnote">In hosted mode Jev selects from eligible models for each request. FaroAI checks the selected model against the current provider price limits before inference.</p>
                <button className="primary-button compact" disabled={saving}>{saving ? 'Savingâ€¦' : 'Save request policy'}</button>
              </form>}
            </>}
          </section>
        </>}
        {section === 'skills' && <><PageTitle eyebrow="SHARED CAPABILITIES" title="Base Skills" description="The same platform release is inherited by every tenant. Existing permissions, connections and model policies still apply." /><BaseSkills /></>}
        {section === 'knowledge' && <><PageTitle eyebrow="RETRIEVAL OPERATIONS" title="Knowledge & embedding jobs" description="Add tenant-owned knowledge, review it before Qdrant indexing, and inspect embedding work." />
          <section className="panel"><PanelTitle title="Embedding jobs" />{tenants.length > 1 && <p className="form-footnote">Showing the selected first tenant in this initial console. Tenant-specific navigation follows the current deployment mode.</p>}{jobs.length === 0 ? <Empty text="No embedding jobs for this tenant yet." /> : <div className="table-wrap"><table><thead><tr><th>Job</th><th>State</th><th>Progress</th><th>Collection / model</th></tr></thead><tbody>{jobs.map((job) => <tr key={job.id}><td><code>{job.id.slice(0, 12)}â€¦</code></td><td><span className={`status-pill ${job.status === 'completed' ? 'active' : job.status === 'failed' ? 'suspended' : 'pending'}`}>{job.status}</span></td><td>{job.completed_documents} / {job.total_documents}</td><td>{job.collection_name}<small>{job.job_kind === 'catalogue_products' ? 'Product catalog · ' : 'Knowledge · '}{job.embedding_model}</small></td></tr>)}</tbody></table></div>}</section>
          <KnowledgeDocuments tenants={tenants} />
        </>}
        {section === 'mcp' && <><PageTitle eyebrow="TOOL CONNECTIVITY" title="MCP connections" description="Configure tenant endpoints and credentials for GIS, GMS, ERP, and other MCP servers." />
          <section className="panel"><PanelTitle title="Tenant MCP connections" />{tenants.length ? <McpConnections tenants={tenants} /> : <Empty text="Create a tenant before configuring MCP connections." />}</section>
          <section className="panel"><PanelTitle title="Existing tenant MCP sources" />{tenants[0] ? <McpSources tenantId={tenants[0].id} /> : <Empty text="No tenant is available." />}</section>
        </>}
        {section === 'suggestions' && <><PageTitle eyebrow="TENANT DISCOVERY" title="Suggestion management" description="Hide a catalog suggestion for one tenant. Other tenants keep seeing it." /><SuggestionManagement tenants={tenants} /></>}
        {section === 'prompt-mapping' && <><PageTitle eyebrow="PROMPT ROUTING" title="Prompt mapping" description="Map a short phrase to an implemented read-only prompt, MCP tool, or Base Skill. The normal tenant, GIS permission, and tool approval checks still apply when a prompt is submitted." /><PromptMappingManagement /></>}
        {section === 'debug' && <><PageTitle eyebrow="TENANT-SCOPED DEBUG" title="Tenant Debug" description="Select a tenant, then sign in with that tenant's own administrator account to inspect its MCP configuration." /><TenantDebug tenants={tenants} /></>}
        {section === 'learning' && <><PageTitle eyebrow="CONSENTED IMPROVEMENT" title="Learning & training" description="Review opted-in AI interactions, add approved answers to tenant search, and prepare supervised fine-tuning datasets." /><LearningOperations tenants={tenants} /></>}
        {section === 'audit' && <><PageTitle eyebrow="ACCOUNTABILITY" title="Audit trail" description="Review platform changes and tenant operations." /><section className="panel">{audit.map((event) => <div className="audit-row roomy" key={event.id}><span className="audit-icon"><ShieldCheck size={13} /></span><div><b>{event.action.replaceAll('.', ' ')}</b><small>{event.actor_email ?? 'System'} Â· {event.resource_type} Â· {event.tenant_id ? `tenant ${event.tenant_id.slice(0, 8)}â€¦` : 'platform'} Â· {new Date(event.created_at).toLocaleString()}</small></div></div>)}</section></>}
        {section === 'settings' && <><PageTitle eyebrow="DEPLOYMENT CONFIGURATION" title="Runtime settings" description="Deployment values are read-only. Root-controlled runtime policies apply to all tenants." /><McpToolDefaults /><RuntimeSettings /><ProductImageEmbeddingModelSettings /><ProductImageTagModelSettings /></>}
      </div>
    </main>
  </div>;
}

function Stat({ icon: Icon, label, value, sub }: { icon: typeof Activity; label: string; value: string | number; sub: string }) { return <article className="stat-card"><div className="stat-top"><span>{label}</span><Icon size={17} /></div><strong>{value}</strong><small>{sub}</small></article>; }
function PanelTitle({ title, action, href }: { title: string; action?: string; href?: string }) { return <div className="panel-title"><h2>{title}</h2>{action && href && <Link href={href}>{action}<ChevronRight size={14} /></Link>}</div>; }
function PageTitle({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) { return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div></div>; }
function Empty({ text }: { text: string }) { return <div className="empty-state"><Boxes size={22} /><p>{text}</p></div>; }

type PromptSuggestionItem = { id: string; prompt: string; module: string };
function SuggestionManagement({ tenants }: { tenants: Tenant[] }) {
  const [tenantId, setTenantId] = useState(tenants[0]?.id ?? '');
  const [items, setItems] = useState<PromptSuggestionItem[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { if (!tenantId && tenants[0]) setTenantId(tenants[0].id); }, [tenants, tenantId]);
  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    setLoadingSuggestions(true); setError(''); setNotice('');
    void adminApi<{ items: PromptSuggestionItem[] }>(`/tenants/${tenantId}/prompt-suggestions`)
      .then((result) => { if (active) { setItems(result.data?.items ?? []); if (!result.success) setError(result.message ?? 'Suggestions could not be loaded.'); } })
      .catch(() => { if (active) setError('Suggestions could not be loaded.'); })
      .finally(() => { if (active) setLoadingSuggestions(false); });
    return () => { active = false; };
  }, [tenantId]);
  async function hideSuggestion(item: PromptSuggestionItem) {
    setBusyId(item.id); setError(''); setNotice('');
    try {
      const result = await adminApi(`/tenants/${tenantId}/prompt-suggestions/${item.id}`, { method: 'DELETE', body: '{}' });
      if (!result.success) { setError(result.message ?? 'The suggestion could not be hidden.'); return; }
      setItems((current) => current.filter((row) => row.id !== item.id));
      setNotice(`Hidden “${item.prompt}” for ${tenants.find((tenant) => tenant.id === tenantId)?.name ?? 'this tenant'}.`);
    } catch { setError('The suggestion could not be hidden.'); }
    finally { setBusyId(''); }
  }
  return <section className="panel">
    {tenants.length === 0 ? <Empty text="Create a tenant before managing tenant-specific suggestions." /> : <>
      <label className="routing-tenant">Tenant<select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label>
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-success" role="status">{notice}</p>}
      {loadingSuggestions ? <div className="empty-state"><LoaderCircle className="spin" size={20} /><p>Loading suggestions…</p></div> : items.length === 0 ? <Empty text="This tenant has hidden every active suggestion." /> : <div className="table-wrap"><table><thead><tr><th>Prompt</th><th>Module</th><th>Action</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td>{item.prompt}</td><td>{item.module.replaceAll('_', ' ')}</td><td><button className="danger-button compact" type="button" disabled={busyId === item.id} onClick={() => void hideSuggestion(item)}>{busyId === item.id ? 'Hiding…' : <><X size={14} /> Delete</>}</button></td></tr>)}</tbody></table></div>}
    </>}
  </section>;
}

type PromptMappingItem = { id: string; source_phrase: string; module_key: string; target_type: 'prompt' | 'mcp_tool' | 'base_skill'; target_ref: string; target_prompt: string; parameters: Record<string, unknown>; active: boolean };
type PromptMappingParameterSuggestion = { id: string; label: string; description: string; parameters: Record<string, unknown> };
type PromptMappingTargetGuide = { description: string; parameter_help: string; placeholder: string; suggestions: PromptMappingParameterSuggestion[] };
type PromptAliasSlotGuide = { name: string; description: string };
type PromptMappingCatalog = { items: PromptMappingItem[]; modules: string[]; prompts: Record<string, string[]>; targets: { mcp_tools: Record<string, string[]>; base_skills: Record<string, string[]>; prompt_tools: Record<string, string>; prompt_skills: Record<string, string>; guides: Record<string, PromptMappingTargetGuide>; alias_slots: Record<string, PromptAliasSlotGuide[]> } };
type PromptMappingDraft = { source_phrase: string; module_key: string; target_type: PromptMappingItem['target_type']; target_ref: string; target_prompt: string; parametersText: string };

function mergeSuggestedParameters(current: Record<string, unknown>, suggested: Record<string, unknown>): Record<string, unknown> {
  const merged = { ...current };
  for (const [key, value] of Object.entries(suggested)) {
    const currentValue = merged[key];
    if (currentValue && value && !Array.isArray(currentValue) && !Array.isArray(value)
      && typeof currentValue === 'object' && typeof value === 'object') {
      merged[key] = mergeSuggestedParameters(currentValue as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

function PromptMappingManagement() {
  const blank = { source_phrase: '', module_key: 'custom_orders', target_type: 'prompt' as const, target_ref: '', target_prompt: '', parametersText: '{}' };
  const [catalog, setCatalog] = useState<PromptMappingCatalog | null>(null);
  const [draft, setDraft] = useState<PromptMappingDraft>(blank);
  const [editingId, setEditingId] = useState('');
  const [loadingMappings, setLoadingMappings] = useState(true);
  const [savingMapping, setSavingMapping] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function loadMappings() {
    setLoadingMappings(true); setError('');
    try {
      const result = await adminApi<PromptMappingCatalog>('/prompt-mappings');
      if (!result.success || !result.data) { setError(result.message ?? 'Prompt mappings could not be loaded.'); return; }
      setCatalog(result.data);
      setDraft((current) => ({ ...current, target_prompt: current.target_prompt || result.data?.prompts[current.module_key]?.[0] || '' }));
    } catch { setError('Prompt mappings could not be loaded.'); }
    finally { setLoadingMappings(false); }
  }
  useEffect(() => { void loadMappings(); }, []);
  const canonicalTargetKey = `${draft.module_key}:${draft.target_prompt}`;
  const canonicalTool = catalog?.targets.prompt_tools[canonicalTargetKey] ?? '';
  const canonicalSkill = catalog?.targets.prompt_skills[canonicalTargetKey] ?? '';
  const targetOptions = draft.target_type === 'mcp_tool' ? (catalog?.targets.mcp_tools[draft.module_key] ?? []).filter((target) => target === canonicalTool)
    : draft.target_type === 'base_skill' ? (catalog?.targets.base_skills[draft.module_key] ?? []).filter((target) => target === canonicalSkill) : [];
  const canSetCustomParameters = draft.target_type === 'mcp_tool' || (draft.target_type === 'base_skill' && draft.target_ref === 'base.jewelry-search');
  const targetGuide = draft.target_type === 'prompt' ? undefined : catalog?.targets.guides[draft.target_ref];
  const aliasTargetRef = draft.target_type === 'prompt' ? canonicalTool || canonicalSkill : draft.target_ref;
  const aliasSlots = catalog?.targets.alias_slots?.[aliasTargetRef] ?? [];
  const promptOptions = catalog?.prompts[draft.module_key] ?? [];
  function addSuggestedParameters(suggested: Record<string, unknown>) {
    setError(''); setNotice('');
    let current: Record<string, unknown>;
    try {
      const parsed = JSON.parse(draft.parametersText || '{}');
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error();
      current = parsed as Record<string, unknown>;
    } catch {
      setError('Fix the JSON before adding a parameter suggestion.');
      return;
    }
    setDraft((value) => ({ ...value, parametersText: JSON.stringify(mergeSuggestedParameters(current, suggested), null, 2) }));
  }
  function changeModule(module_key: string) {
    setDraft((current) => {
      const target_prompt = catalog?.prompts[module_key]?.[0] ?? '';
      const key = `${module_key}:${target_prompt}`;
      const target_ref = current.target_type === 'mcp_tool' ? catalog?.targets.prompt_tools[key] ?? ''
        : current.target_type === 'base_skill' ? catalog?.targets.prompt_skills[key] ?? '' : '';
      return { ...current, module_key, target_ref, target_prompt, parametersText: '{}' };
    });
  }
  async function saveMapping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setNotice('');
    let parameters: Record<string, unknown>;
    try {
      const parsed = JSON.parse(draft.parametersText || '{}');
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error();
      parameters = parsed as Record<string, unknown>;
    } catch { setError('Custom parameters must be a JSON object, for example {"limit":20}.'); return; }
    setSavingMapping(true);
    try {
      const body = { source_phrase: draft.source_phrase, module_key: draft.module_key, target_type: draft.target_type,
        target_ref: draft.target_ref, target_prompt: draft.target_prompt, parameters };
      const result = await adminApi<PromptMappingItem>(editingId ? `/prompt-mappings/${editingId}` : '/prompt-mappings', {
        method: editingId ? 'PUT' : 'POST', body: JSON.stringify(body),
      });
      if (!result.success) { setError(result.message ?? 'The mapping could not be saved.'); return; }
      setNotice(editingId ? 'Prompt mapping updated.' : 'Prompt mapping created.');
      setEditingId('');
      setDraft({ ...blank, target_prompt: catalog?.prompts[blank.module_key]?.[0] ?? '' });
      await loadMappings();
    } catch { setError('The mapping could not be saved.'); }
    finally { setSavingMapping(false); }
  }
  function editMapping(item: PromptMappingItem) {
    setEditingId(item.id); setNotice(''); setError('');
    setDraft({ source_phrase: item.source_phrase, module_key: item.module_key, target_type: item.target_type,
      target_ref: item.target_ref, target_prompt: item.target_prompt, parametersText: JSON.stringify(item.parameters ?? {}, null, 2) });
  }
  async function deleteMapping(item: PromptMappingItem) {
    setBusyId(item.id); setError(''); setNotice('');
    try {
      const result = await adminApi(`/prompt-mappings/${item.id}`, { method: 'DELETE', body: '{}' });
      if (!result.success) { setError(result.message ?? 'The mapping could not be deleted.'); return; }
      if (editingId === item.id) { setEditingId(''); setDraft(blank); }
      setNotice(`Removed the mapping for “${item.source_phrase}”.`);
      await loadMappings();
    } catch { setError('The mapping could not be deleted.'); }
    finally { setBusyId(''); }
  }
  return <>
    <section className="panel">
      <form className="prompt-mapping-form" onSubmit={(event) => void saveMapping(event)}>
        <div className="prompt-mapping-grid">
          <label className="prompt-alias-field">Prompt alias<input value={draft.source_phrase} onChange={(event) => setDraft((current) => ({ ...current, source_phrase: event.target.value }))} placeholder="sales {period}" required maxLength={120} />
            <span>Use curly placeholders as whole words. Captured values stay in the submitted prompt and are passed only to fields supported by the selected target.</span>
            <span><b>Supported for {aliasTargetRef || 'this canonical prompt'}:</b> {aliasSlots.length ? aliasSlots.map((slot) => <span className="prompt-alias-slot" key={slot.name}><code>{`{${slot.name}}`}</code> {slot.description}</span>) : 'No typed placeholders are available for this target; use a literal alias.'}</span>
          </label>
          <label>Module<select value={draft.module_key} onChange={(event) => changeModule(event.target.value)}>{(catalog?.modules ?? []).map((module) => <option key={module} value={module}>{module.replaceAll('_', ' ')}</option>)}</select></label>
          <label>Target type<select value={draft.target_type} onChange={(event) => { const target_type = event.target.value as PromptMappingItem['target_type']; const key = `${draft.module_key}:${draft.target_prompt}`; const target_ref = target_type === 'mcp_tool' ? catalog?.targets.prompt_tools[key] ?? '' : target_type === 'base_skill' ? catalog?.targets.prompt_skills[key] ?? '' : ''; setDraft((current) => ({ ...current, target_type, target_ref, parametersText: target_type === 'mcp_tool' ? current.parametersText : '{}' })); }}><option value="prompt">Canonical prompt</option><option value="mcp_tool">Read-only MCP tool</option><option value="base_skill">Read-only Base Skill</option></select></label>
          {draft.target_type !== 'prompt' && <label>Target function<select value={draft.target_ref} onChange={(event) => setDraft((current) => ({ ...current, target_ref: event.target.value, parametersText: '{}' }))} required><option value="">Select a read-only target</option>{targetOptions.map((target) => <option key={target} value={target}>{target}</option>)}</select></label>}
          <label>Canonical prompt<select value={draft.target_prompt} onChange={(event) => { const target_prompt = event.target.value; const key = `${draft.module_key}:${target_prompt}`; const target_ref = draft.target_type === 'mcp_tool' ? catalog?.targets.prompt_tools[key] ?? '' : draft.target_type === 'base_skill' ? catalog?.targets.prompt_skills[key] ?? '' : ''; setDraft((current) => ({ ...current, target_prompt, target_ref, parametersText: current.target_ref === target_ref ? current.parametersText : '{}' })); }} required><option value="">Select a supported prompt</option>{promptOptions.map((prompt) => <option key={prompt} value={prompt}>{prompt}</option>)}</select></label>
          {canSetCustomParameters && <label className="prompt-mapping-parameters">Custom parameters (JSON)<textarea rows={5} value={draft.parametersText} onChange={(event) => setDraft((current) => ({ ...current, parametersText: event.target.value }))} placeholder={targetGuide?.placeholder ?? '{}'} aria-describedby="prompt-mapping-parameter-help" /></label>}
        </div>
        {draft.target_type !== 'prompt' && <section className="prompt-mapping-guide" aria-live="polite">
          <div><strong>{draft.target_ref || 'Target function'}{targetGuide ? ` · ${targetGuide.description}` : ''}</strong>
            <p id="prompt-mapping-parameter-help">{targetGuide?.parameter_help ?? (draft.target_ref ? 'This target does not accept custom parameters.' : 'Choose a target function to see its supported parameters.')}</p>
            {canSetCustomParameters && targetGuide && <>
              <h3>Parameter suggestions</h3><p className="prompt-mapping-suggestion-note">Click to add or update these fields in the JSON. Other fields are kept; replace example values before saving.</p>
              <div className="prompt-mapping-parameter-suggestions">{targetGuide.suggestions.map((item) => <button key={item.id} type="button" onClick={() => addSuggestedParameters(item.parameters)} title={item.description}>
                <span>{item.label}</span><small>{item.description}</small>
              </button>)}</div>
            </>}
          </div>
        </section>}
        <p className="form-footnote">Mappings are tenant-independent and read-only in this release. The selected prompt is submitted through FaroAI’s normal scope, GIS View permission, and MCP approval checks.</p>
        <div className="inline-actions"><button className="primary-button compact" type="submit" disabled={savingMapping || loadingMappings || !catalog}>{savingMapping ? 'Saving…' : editingId ? 'Save mapping' : 'Add mapping'}</button>{editingId && <button className="secondary-button compact" type="button" onClick={() => { setEditingId(''); setDraft(blank); }}>Cancel edit</button>}</div>
      </form>
    </section>
    <section className="panel"><div className="panel-title"><h2>Prompt mappings</h2><span>{catalog?.items.length ?? 0} active mappings</span></div>
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-success" role="status">{notice}</p>}
      {loadingMappings ? <div className="empty-state"><LoaderCircle className="spin" size={20} /><p>Loading prompt mappings…</p></div> : !catalog?.items.length ? <Empty text="No prompt aliases have been configured." /> : <div className="table-wrap"><table><thead><tr><th>Prompt alias</th><th>Module</th><th>Target</th><th>Canonical prompt</th><th>Action</th></tr></thead><tbody>{catalog.items.map((item) => <tr key={item.id}><td>{item.source_phrase}</td><td>{item.module_key.replaceAll('_', ' ')}</td><td>{item.target_type === 'prompt' ? 'Prompt' : item.target_ref}<small>{item.target_type}</small></td><td>{item.target_prompt}</td><td><div className="inline-actions"><button className="secondary-button compact" type="button" onClick={() => editMapping(item)}>Edit</button><button className="danger-button compact" type="button" disabled={busyId === item.id} onClick={() => void deleteMapping(item)}>{busyId === item.id ? 'Removing…' : 'Delete'}</button></div></td></tr>)}</tbody></table></div>}
    </section>
  </>;
}

type BaseSkillCatalog = { release: string; release_digest: string; skills: Array<{ id: string; name: string; description: string; version: string; status: 'ready' | 'planned'; executor: string }> };
function BaseSkills() {
  const [catalog, setCatalog] = useState<BaseSkillCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  async function loadCatalog() {
    setLoading(true); setError('');
    try {
      const response = await adminApi<BaseSkillCatalog>('/skills/base');
      if (!response.success || !response.data) { setError(response.message ?? 'Base Skills could not be loaded.'); return; }
      setCatalog(response.data);
    } catch { setError('Base Skills could not be loaded.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void loadCatalog(); }, []);
  return <section className="panel">
    <PanelTitle title="Platform catalog" />
    <p className="form-footnote">All tenants inherit this catalog automatically. Available workflows still require the appropriate tenant configuration and permissions.</p>
    {loading ? <p role="status">Loading Base Skills...</p> : error ? <div><p className="form-error" role="alert">{error}</p><button type="button" className="soft-button" onClick={() => void loadCatalog()}>Try again</button></div> : catalog && <>
      <p className="form-footnote">Release {catalog.release} · {catalog.skills.filter((skill) => skill.status === 'ready').length} available workflows</p>
      <div className="table-wrap"><table><thead><tr><th>Skill</th><th>Purpose</th><th>Version</th><th>Status</th></tr></thead><tbody>{catalog.skills.map((skill) => <tr key={skill.id}><td><b>{skill.name}</b><small>{skill.id}</small></td><td>{skill.description}</td><td>{skill.version}</td><td><span className={`status-pill ${skill.status === 'ready' ? 'active' : 'pending'}`}>{skill.status === 'ready' ? 'Available' : 'Planned'}</span></td></tr>)}</tbody></table></div>
    </>}
  </section>;
}

function ProviderPriceLimits({ provider, onSaved, onError, onNotice }: { provider: Provider; onSaved: () => Promise<void>; onError: (message: string) => void; onNotice: (message: string) => void }) {
  const [inputLimit, setInputLimit] = useState(String(provider.max_input_usd_per_million_tokens));
  const [outputLimit, setOutputLimit] = useState(String(provider.max_output_usd_per_million_tokens));
  const [embeddingInputLimit, setEmbeddingInputLimit] = useState(String(provider.max_embedding_input_usd_per_million_tokens));
  const [imageLimit, setImageLimit] = useState(String(provider.max_image_usd_per_image));
  const [tagInputLimit, setTagInputLimit] = useState(String(provider.max_product_image_tag_input_usd_per_million_tokens));
  const [tagOutputLimit, setTagOutputLimit] = useState(String(provider.max_product_image_tag_output_usd_per_million_tokens));
  const [syncing, setSyncing] = useState(false);
  useEffect(() => {
    setInputLimit(String(provider.max_input_usd_per_million_tokens));
    setOutputLimit(String(provider.max_output_usd_per_million_tokens));
    setEmbeddingInputLimit(String(provider.max_embedding_input_usd_per_million_tokens));
    setImageLimit(String(provider.max_image_usd_per_image));
    setTagInputLimit(String(provider.max_product_image_tag_input_usd_per_million_tokens));
    setTagOutputLimit(String(provider.max_product_image_tag_output_usd_per_million_tokens));
  }, [provider.id, provider.max_input_usd_per_million_tokens, provider.max_output_usd_per_million_tokens, provider.max_embedding_input_usd_per_million_tokens, provider.max_image_usd_per_image, provider.max_product_image_tag_input_usd_per_million_tokens, provider.max_product_image_tag_output_usd_per_million_tokens]);

  async function discover() {
    setSyncing(true); onError(''); onNotice('');
    const result = await adminApi('/providers/' + provider.id + '/models/discover', { method: 'POST', body: JSON.stringify({}) });
    setSyncing(false);
    if (!result.success) { onError(result.message ?? 'Provider models could not be synced.'); return; }
    onNotice('Provider model catalog and prices synced. Models above the connection limits remain unavailable to Jev.');
    await onSaved();
  }

  async function saveLimits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Number(inputLimit);
    const output = Number(outputLimit);
    const embeddingInput = Number(embeddingInputLimit);
    const image = Number(imageLimit);
    const tagInput = Number(tagInputLimit);
    const tagOutput = Number(tagOutputLimit);
    if (![input, output, embeddingInput, image, tagInput, tagOutput].every((value) => Number.isFinite(value) && value >= 0 && value <= 10)) {
      onError('Enter chat, embedding, and product-image tag token limits from $0 to $10 per 1M tokens, and image limits from $0 to $10 per image.');
      return;
    }
    onError(''); onNotice('');
    setSyncing(true);
    try {
      const result = await adminApi<{
        max_embedding_input_usd_per_million_tokens: number;
        max_product_image_tag_input_usd_per_million_tokens: number;
        max_product_image_tag_output_usd_per_million_tokens: number;
      }>(`/providers/${provider.id}/price-limits`, {
        method: 'PUT',
        body: JSON.stringify({
          max_input_usd_per_million_tokens: input,
          max_output_usd_per_million_tokens: output,
          max_embedding_input_usd_per_million_tokens: embeddingInput,
          max_image_usd_per_image: image,
          max_product_image_tag_input_usd_per_million_tokens: tagInput,
          max_product_image_tag_output_usd_per_million_tokens: tagOutput,
        }),
      });
      if (!result.success) {
        onError(result.message ?? 'Provider price limits could not be saved.');
        return;
      }
      const savedEmbeddingLimit = result.data?.max_embedding_input_usd_per_million_tokens;
      const savedTagInput = result.data?.max_product_image_tag_input_usd_per_million_tokens;
      const savedTagOutput = result.data?.max_product_image_tag_output_usd_per_million_tokens;
      if (typeof savedEmbeddingLimit !== 'number' || Math.abs(savedEmbeddingLimit - embeddingInput) > 1e-9
          || typeof savedTagInput !== 'number' || Math.abs(savedTagInput - tagInput) > 1e-9
          || typeof savedTagOutput !== 'number' || Math.abs(savedTagOutput - tagOutput) > 1e-9) {
        onError('The server did not confirm the product embedding and visual-tag price limits. Reload the page and check the saved values.');
        return;
      }
      await onSaved();
      onNotice(`Limits saved. Product-embedding text cap: $${savedEmbeddingLimit}/1M tokens; visual-tag caps: $${savedTagInput}/1M input and $${savedTagOutput}/1M output. Chat model eligibility is unchanged.`);
    } catch {
      onError('Could not confirm the save. Reload the page and check the stored limit before trying again.');
    } finally {
      setSyncing(false);
    }
  }

  return <div className="provider-pricing">
    <div className="provider-model-toolbar"><div><b>Automatic model eligibility</b><small>{provider.eligible_model_count} eligible from {provider.discovered_model_count} discovered</small></div><button className="secondary-button" type="button" disabled={syncing} onClick={() => void discover()}>{syncing ? 'Syncingâ€¦' : 'Refresh catalog'}</button></div>
    <form className="provider-form provider-limit-form" onSubmit={saveLimits}>
      <label>Maximum chat input price (USD / 1M tokens)<input aria-label={`${provider.name} maximum chat input price`} type="number" min="0" max="10" step="any" value={inputLimit} onChange={(event) => setInputLimit(event.target.value)} required /></label>
      <label>Maximum chat output price (USD / 1M tokens)<input aria-label={`${provider.name} maximum chat output price`} type="number" min="0" max="10" step="any" value={outputLimit} onChange={(event) => setOutputLimit(event.target.value)} required /></label>
      <label>Maximum product-embedding text price (USD / 1M tokens)<input aria-label={`${provider.name} maximum product-embedding text price`} type="number" min="0" max="10" step="any" value={embeddingInputLimit} onChange={(event) => setEmbeddingInputLimit(event.target.value)} required /></label>
      <label>Maximum image embedding price (USD / image)<input aria-label={`${provider.name} maximum image embedding price`} type="number" min="0" max="10" step="any" value={imageLimit} onChange={(event) => setImageLimit(event.target.value)} required /></label>
      <label>Maximum product-image tag input price (USD / 1M tokens)<input aria-label={`${provider.name} maximum product-image tag input price`} type="number" min="0" max="10" step="any" value={tagInputLimit} onChange={(event) => setTagInputLimit(event.target.value)} required /></label>
      <label>Maximum product-image tag output price (USD / 1M tokens)<input aria-label={`${provider.name} maximum product-image tag output price`} type="number" min="0" max="10" step="any" value={tagOutputLimit} onChange={(event) => setTagOutputLimit(event.target.value)} required /></label>
      <button className="soft-button" type="submit" disabled={syncing}>{syncing ? 'Refreshing catalog…' : 'Save limits'}</button>
    </form>
    <small>{provider.provider === 'openrouter' ? (provider.jev_eligible ? 'Jev 1.13 chat routing is ready on this connection. ' : 'Jev 1.13 needs an enabled OpenRouter connection, a saved API key, and a chat input limit of at least $0.042 / 1M tokens. ') : ''}Product-image embedding and visual-tag generation use independent price caps; neither cap changes Jev chat model eligibility. {provider.models_synced_at ? `Last catalog sync ${new Date(provider.models_synced_at).toLocaleString()}. ` : 'Catalog has not been synced yet. '}{' '}Synced provider rates are refreshed automatically. Free and unknown-price models are excluded from Jev. Tag models are separately selected in Runtime settings.</small>
  </div>;
}

export function McpConnections({ tenants, apiBase = '/api/admin' }: { tenants: Tenant[]; apiBase?: '/api/admin' | '/api/tenant' }) {
  const [tenantId, setTenantId] = useState(tenants[0]?.id ?? '');
  const [connections, setConnections] = useState<Partial<Record<McpIntegration, McpConnection>>>({});
  const [loadingConnections, setLoadingConnections] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (!tenants.some((tenant) => tenant.id === tenantId)) setTenantId(tenants[0]?.id ?? ''); }, [tenants, tenantId]);
  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    setLoadingConnections(true);
    setError('');
    const path = apiBase === '/api/tenant' ? '/mcp/connections' : `/tenants/${tenantId}/mcp/connections`;
    void requestApi<{ items: McpConnection[] }>(apiBase, path)
      .then((result) => {
        if (!active) return;
        if (!result.success) { setError(result.message ?? 'MCP connections could not be loaded.'); return; }
        setConnections(Object.fromEntries((result.data?.items ?? []).map((item) => [item.integration_key, item])));
      })
      .catch(() => { if (active) setError('MCP connections could not be loaded.'); })
      .finally(() => { if (active) setLoadingConnections(false); });
    return () => { active = false; };
  }, [tenantId, apiBase]);
  const integrations: Array<{ key: McpIntegration; title: string }> = [
    { key: 'gis', title: 'GIS MCP' }, { key: 'gms', title: 'GMS MCP' },
    { key: 'erp', title: 'ERP MCP' }, { key: 'custom', title: 'Other MCP' },
  ];
  return <div className="mcp-connections">
    {apiBase === '/api/admin' && tenants.length > 1 && <label className="routing-tenant">Tenant<select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label>}
    <p className="form-footnote">Each tenant has separate MCP credentials. Endpoints must use HTTPS and a host approved by the deployment operator. In Docker, localhost points to the AI service container itself, not the Windows host or another container. Testing discovers tools and applies the root default; review the selected tools afterward.</p>
    {error && <p className="admin-alert" role="alert">{error}</p>}
    {loadingConnections ? <div className="empty-state"><LoaderCircle className="spin" size={20} /><p>Loading MCP connectionsâ€¦</p></div> : <div className="mcp-connection-grid">{integrations.map((item) => <McpConnectionCard key={`${tenantId}-${item.key}`} tenantId={tenantId} integration={item.key} title={item.title} connection={connections[item.key]} apiBase={apiBase} onChange={(connection) => setConnections((current) => ({ ...current, [item.key]: connection }))} />)}</div>}
  </div>;
}

type TenantWorkspaceSession = { email: string; tenant: { id: string; name: string; status: string }; expires_in_seconds: number };

function TenantDebug({ tenants }: { tenants: Tenant[] }) {
  const [tenantId, setTenantId] = useState('');
  const [session, setSession] = useState<TenantWorkspaceSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const selectedTenant = tenants.find((tenant) => tenant.id === tenantId) ?? null;

  useEffect(() => {
    let active = true;
    void Promise.all([
      adminApi<{ tenant_id: string | null }>('/system/debug-tenant'),
      requestApi<TenantWorkspaceSession>('/api/tenant', '/auth/session'),
    ]).then(async ([context, tenantSession]) => {
      if (!active) return;
      const contextTenantId = context.data?.tenant_id ?? tenants.find((tenant) => tenant.status === 'active')?.id ?? tenants[0]?.id ?? '';
      setTenantId(contextTenantId);
      if (!tenantSession.success || !tenantSession.data) {
        setLoginOpen(true);
      } else if (tenantSession.data.tenant.id === contextTenantId) {
        setSession(tenantSession.data);
      } else {
        await requestApi('/api/tenant', '/auth/logout', { method: 'POST', body: '{}' });
        if (active) {
          setNotice('Signed out of the previous tenant workspace because it did not match the selected tenant.');
          setLoginOpen(true);
        }
      }
    }).catch(() => { if (active) setError('The tenant debug workspace could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenants]);

  async function selectTenant(nextTenantId: string) {
    if (!nextTenantId || nextTenantId === tenantId) return;
    setSaving(true); setError(''); setNotice('');
    const result = await adminApi<{ tenant_id: string }>('/system/debug-tenant', {
      method: 'PUT', body: JSON.stringify({ tenant_id: nextTenantId }),
    });
    if (!result.success || !result.data) {
      setSaving(false); setError(result.message ?? 'The debug tenant could not be saved.'); return;
    }
    if (session && session.tenant.id !== nextTenantId) {
      const logout = await requestApi('/api/tenant', '/auth/logout', { method: 'POST', body: '{}' });
      if (!logout.success) {
        setSaving(false); setError(logout.message ?? 'Sign out of the previous tenant before switching.'); return;
      }
      setSession(null);
    }
    setTenantId(nextTenantId); setSaving(false); setNotice('Debug tenant saved. Sign in with that tenant’s own administrator account to continue.');
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTenant) return;
    setSaving(true); setError(''); setNotice('');
    const result = await requestApi<TenantWorkspaceSession>('/api/tenant', '/auth/login', {
      method: 'POST', body: JSON.stringify({ email, password }),
    });
    setSaving(false);
    setPassword('');
    if (!result.success || !result.data) { setError(result.message ?? 'Tenant sign-in failed.'); return; }
    if (result.data.tenant.id !== selectedTenant.id) {
      await requestApi('/api/tenant', '/auth/logout', { method: 'POST', body: '{}' });
      setSession(null); setError('These credentials belong to a different tenant. Sign in with an administrator account for the selected tenant.'); return;
    }
    setSession(result.data); setLoginOpen(false); setEmail('');
    setNotice(`Signed in to ${selectedTenant.name} as ${result.data.email}.`);
  }

  async function signOut() {
    setSaving(true); setError('');
    const result = await requestApi('/api/tenant', '/auth/logout', { method: 'POST', body: '{}' });
    setSaving(false);
    if (!result.success) { setError(result.message ?? 'Tenant sign-out failed.'); return; }
    setSession(null); setNotice('Signed out of the tenant workspace.');
  }

  return <>
    <section className="panel tenant-debug-panel">
      <div className="panel-title"><h2>Debug tenant</h2><span className="status-pill pending">Root selected</span></div>
      <p className="form-footnote">This page keeps public discovery unchanged. Select a tenant, then authenticate with its real tenant-admin account. FaroAI checks that the login belongs to the selected tenant before showing its MCP settings.</p>
      <div className="tenant-debug-controls">
        <label>Tenant<select value={tenantId} onChange={(event) => void selectTenant(event.target.value)} disabled={loading || saving || tenants.length === 0}>
          {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}{tenant.status !== 'active' ? ` (${tenant.status})` : ''}</option>)}
        </select></label>
        <div className="tenant-debug-id"><small>Tenant ID</small><code>{selectedTenant?.id ?? 'No tenant selected'}</code></div>
        {session
          ? <button className="secondary-button" type="button" onClick={() => void signOut()} disabled={saving}><LogOut size={14} /> Sign out {session.tenant.name}</button>
          : <button className="primary-button compact" type="button" onClick={() => { setError(''); setLoginOpen(true); }} disabled={!selectedTenant || selectedTenant.status !== 'active' || loading || saving}><LogIn size={14} /> Sign in to tenant</button>}
      </div>
      {loading && <p role="status">Loading tenant debug context…</p>}
      {selectedTenant?.status !== 'active' && selectedTenant && <p className="form-footnote">This tenant is {selectedTenant.status}; tenant sign-in is unavailable until it is active.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
    </section>
    {session && selectedTenant && <section className="panel">
      <div className="panel-title"><h2>{session.tenant.name} MCP connections</h2><span className="status-pill active">Tenant session verified</span></div>
      <McpConnections tenants={[selectedTenant]} apiBase="/api/tenant" />
    </section>}
    {loginOpen && <div className="tenant-login-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setLoginOpen(false); }}>
      <section className="tenant-login-dialog" role="dialog" aria-modal="true" aria-labelledby="tenant-debug-login-title">
        <div className="panel-title"><h2 id="tenant-debug-login-title">Sign in to {selectedTenant?.name}</h2><button className="secondary-button" type="button" onClick={() => setLoginOpen(false)} disabled={saving}>Close</button></div>
        <p className="form-footnote">Use a tenant administrator account provisioned for this tenant. The credentials are checked by the tenant login endpoint; the root session does not impersonate the tenant.</p>
        <form className="admin-form" onSubmit={(event) => void signIn(event)}>
          <label>Email address<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          <div className="tenant-login-actions"><button className="primary-button compact" disabled={saving}>{saving ? 'Signing in…' : `Sign in to ${selectedTenant?.name ?? 'tenant'}`}</button></div>
        </form>
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>
    </div>}
  </>;
}

function McpConnectionCard({ tenantId, integration, title, connection, apiBase, onChange }: {
  tenantId: string; integration: McpIntegration; title: string; connection?: McpConnection; apiBase: '/api/admin' | '/api/tenant';
  onChange: (connection: McpConnection) => void;
}) {
  const [displayName, setDisplayName] = useState(connection?.display_name ?? title);
  const [endpointUrl, setEndpointUrl] = useState(connection?.endpoint_url ?? '');
  const [authMethod, setAuthMethod] = useState<'bearer' | 'x-api-key'>(connection?.auth_method ?? 'bearer');
  const [apiKey, setApiKey] = useState('');
  const [enabled, setEnabled] = useState(connection?.enabled ?? true);
  const [allowedTools, setAllowedTools] = useState<string[]>(connection?.allowed_tools ?? []);
  const [discoveredTools, setDiscoveredTools] = useState<string[]>(connection?.discovered_tools ?? []);
  const [status, setStatus] = useState<McpConnection['connection_status']>(connection?.connection_status ?? 'untested');
  const [secretHint, setSecretHint] = useState(connection?.secret_hint ?? null);
  const [checkedAt, setCheckedAt] = useState(connection?.last_checked_at ?? null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDisplayName(connection?.display_name ?? title);
    setEndpointUrl(connection?.endpoint_url ?? '');
    setAuthMethod(connection?.auth_method ?? 'bearer');
    setEnabled(connection?.enabled ?? true);
    setAllowedTools(connection?.allowed_tools ?? []);
    setDiscoveredTools(connection?.discovered_tools ?? []);
    setStatus(connection?.connection_status ?? 'untested');
    setSecretHint(connection?.secret_hint ?? null);
    setCheckedAt(connection?.last_checked_at ?? null);
    setApiKey('');
  }, [connection, title]);

  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const path = apiBase === '/api/tenant' ? `/mcp/connections/${integration}` : `/tenants/${tenantId}/mcp/connections/${integration}`;
      const result = await requestApi<McpConnection>(apiBase, path, {
        method: 'PUT', body: JSON.stringify({ display_name: displayName, endpoint_url: endpointUrl, auth_method: authMethod, api_key: apiKey || undefined, enabled, allowed_tools: allowedTools }),
      });
      if (!result.success || !result.data) { setError(result.message ?? 'MCP connection could not be saved.'); return; }
      setApiKey('');
      setStatus(result.data.connection_status); setSecretHint(result.data.secret_hint); setAllowedTools(result.data.allowed_tools);
      setDiscoveredTools(result.data.discovered_tools); setCheckedAt(result.data.last_checked_at);
      onChange(result.data);
      setNotice('Connection settings saved. Test the connection before approving tools.');
    } catch { setError('MCP connection could not be saved.'); }
    finally { setBusy(false); }
  }

  async function testConnection() {
    setBusy(true); setError(''); setNotice('');
    try {
      const path = apiBase === '/api/tenant' ? `/mcp/connections/${integration}/test` : `/tenants/${tenantId}/mcp/connections/${integration}/test`;
      const result = await requestApi<{ connection_status: 'connected'; discovered_tools: string[]; allowed_tools: string[] }>(apiBase, path, { method: 'POST', body: '{}' });
      if (!result.success || !result.data) { setStatus('error'); setError(result.message ?? 'MCP server could not be verified.'); return; }
      setStatus('connected'); setDiscoveredTools(result.data.discovered_tools); setAllowedTools(result.data.allowed_tools);
      setCheckedAt(new Date().toISOString());
      if (connection) onChange({ ...connection, connection_status: 'connected', discovered_tools: result.data.discovered_tools, allowed_tools: result.data.allowed_tools, last_checked_at: new Date().toISOString() });
      setNotice(`Connected. Found ${result.data.discovered_tools.length} tools. The root default selected the initial permissions; review the checkboxes and save any changes.`);
    } catch { setError('MCP server could not be verified.'); }
    finally { setBusy(false); }
  }

  function toggleTool(tool: string, checked: boolean) {
    setAllowedTools((current) => checked ? [...new Set([...current, tool])] : current.filter((item) => item !== tool));
  }

  return <article className="mcp-connection-card">
    <div className="mcp-connection-heading"><div><p className="eyebrow">TENANT MCP</p><h3>{title}</h3></div><span className={`status-pill ${status === 'connected' ? 'active' : status === 'error' ? 'suspended' : 'pending'}`}>{status}</span></div>
    <form className="mcp-connection-form" onSubmit={save}>
      <label>Connection name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required maxLength={120} /></label>
      <label>Endpoint URL<input type="url" value={endpointUrl} onChange={(event) => setEndpointUrl(event.target.value)} placeholder="https://mcp.example.com/mcp" required maxLength={1000} /></label>
      <label>API key location<select value={authMethod} onChange={(event) => setAuthMethod(event.target.value as 'bearer' | 'x-api-key')}><option value="bearer">Authorization: Bearer</option><option value="x-api-key">X-API-Key header</option></select></label>
      <label>API key<input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="new-password" placeholder={secretHint ? `${secretHint} â€” leave blank to keep` : 'Enter API key'} required={!connection} /></label>
      <label className="mcp-enabled"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Enable this connection</label>
      <div className="mcp-connection-actions"><button className="primary-button compact" type="submit" disabled={busy}>{busy ? 'Savingâ€¦' : 'Save connection'}</button><button className="secondary-button" type="button" onClick={() => void testConnection()} disabled={busy || !connection}>{busy ? 'Workingâ€¦' : 'Test connection'}</button></div>
    </form>
    {secretHint && <p className="secret-status"><ShieldCheck size={14} /> API key stored encrypted Â· {secretHint}</p>}
    {checkedAt && <p className="mcp-checked">Last tested {new Date(checkedAt).toLocaleString()}</p>}
    {discoveredTools.length > 0 && <fieldset className="mcp-tools"><legend>Tools Jev is allowed to call</legend>{discoveredTools.map((tool) => <label key={tool}><input type="checkbox" checked={allowedTools.includes(tool)} onChange={(event) => toggleTool(tool, event.target.checked)} />{tool}</label>)}<button className="secondary-button" type="button" onClick={() => void save()} disabled={busy}>Save allowed tools</button></fieldset>}
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status">{notice}</p>}
  </article>;
}

function McpSources({ tenantId }: { tenantId: string }) {
  const [items, setItems] = useState<Array<{ id: string; name: string; mode: string; status: string; last_synced_at: string | null }>>([]);
  useEffect(() => { void adminApi<{ items: typeof items }>(`/tenants/${tenantId}/mcp/sources`).then((result) => setItems(result.data?.items ?? [])).catch(() => setItems([])); }, [tenantId]);
  if (!items.length) return <Empty text="No MCP sources registered for this tenant." />;
  return <div className="table-wrap"><table><thead><tr><th>Source</th><th>Mode</th><th>Status</th><th>Last synced</th></tr></thead><tbody>{items.map((source) => <tr key={source.id}><td>{source.name}<small>{source.id}</small></td><td>{source.mode}</td><td><span className={`status-pill ${source.status === 'active' ? 'active' : 'pending'}`}>{source.status}</span></td><td>{source.last_synced_at ? new Date(source.last_synced_at).toLocaleString() : 'Not synced'}</td></tr>)}</tbody></table></div>;
}

type KnowledgeDocumentRow = {
  id: string; title: string; language: string; content_version: string; status: string;
  approved_by: string | null; approved_at: string | null; content_preview: string; character_count: number;
  updated_at: string;
};

function KnowledgeDocuments({ tenants }: { tenants: Tenant[] }) {
  const [tenantId, setTenantId] = useState('');
  const [items, setItems] = useState<KnowledgeDocumentRow[]>([]);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<'en' | 'th' | 'fr'>('en');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { if (tenants.length && !tenantId) setTenantId(tenants[0].id); }, [tenants, tenantId]);
  useEffect(() => {
    if (!tenantId) return;
    setError('');
    void adminApi<{ items: KnowledgeDocumentRow[] }>(`/tenants/${tenantId}/knowledge/documents?limit=50`)
      .then((result) => {
        setItems(result.data?.items ?? []);
        if (!result.success) setError(result.message ?? 'Knowledge documents could not be loaded.');
      }).catch(() => setError('Knowledge documents could not be loaded.'));
  }, [tenantId, notice]);

  async function addDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId || !title.trim() || !content.trim()) return;
    setBusy(true); setError(''); setNotice('');
    const result = await adminApi<KnowledgeDocumentRow>(`/tenants/${tenantId}/knowledge/documents`, {
      method: 'POST', body: JSON.stringify({ title, language, content }),
    });
    setBusy(false);
    if (!result.success) { setError(result.message ?? 'The knowledge document could not be saved.'); return; }
    setTitle(''); setContent(''); setNotice('Saved as pending review. Approve it to start Qdrant indexing.');
  }

  async function approveDocument(documentId: string) {
    setBusy(true); setError(''); setNotice('');
    const result = await adminApi<{ id: string; status: string; job_id: string }>(`/tenants/${tenantId}/knowledge/documents/${documentId}/approve`, { method: 'POST', body: '{}' });
    setBusy(false);
    if (!result.success) { setError(result.message ?? 'The knowledge document could not be approved.'); return; }
    setNotice('Approved. Qdrant indexing has been queued; the document becomes available for learning after indexing completes.');
  }

  if (!tenants.length) return <section className="panel"><Empty text="Create a tenant before adding knowledge documents." /></section>;
  return <>
    <section className="panel">
      <PanelTitle title="Add tenant knowledge" />
      <p className="form-footnote">Paste trusted business facts or product descriptions as plain text or Markdown. New documents stay pending until a platform admin reviews and approves them. Approval starts tenant-scoped Qdrant indexing; it does not train a model.</p>
      <form className="admin-form" onSubmit={(event) => void addDocument(event)}>
        <label>Tenant<select value={tenantId} onChange={(event) => setTenantId(event.target.value)} required>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label>
        <div className="form-grid">
          <label>Document title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={300} required placeholder="KT product knowledge — test snapshot" /></label>
          <label>Language<select value={language} onChange={(event) => setLanguage(event.target.value as 'en' | 'th' | 'fr')}><option value="en">English</option><option value="th">Thai</option><option value="fr">French</option></select></label>
        </div>
        <label>Document text<textarea value={content} onChange={(event) => setContent(event.target.value)} maxLength={100000} rows={9} required placeholder="Paste the source text here…" /></label>
        <small>{content.length.toLocaleString()} / 100,000 characters</small>
        <button className="primary-button compact" type="submit" disabled={busy || !title.trim() || !content.trim()}>{busy ? 'Saving…' : 'Save for review'}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status">{notice}</p>}
    </section>
    <section className="panel">
      <PanelTitle title="Tenant knowledge documents" />
      {!items.length ? <Empty text="No knowledge documents for this tenant yet." /> : <div className="learning-document-list">
        {items.map((document) => <article className="learning-document-row" key={document.id}>
          <div><strong>{document.title}</strong><small>{document.language.toUpperCase()} · {document.character_count.toLocaleString()} characters · updated {new Date(document.updated_at).toLocaleString()}</small><p>{document.content_preview}{document.character_count > document.content_preview.length ? '…' : ''}</p>
            {document.approved_by && <small>Approved by {document.approved_by}{document.approved_at ? ` · ${new Date(document.approved_at).toLocaleString()}` : ''}</small>}</div>
          <div className="learning-actions"><span className={`status-pill ${document.status === 'approved' ? 'active' : document.status === 'removed' ? 'suspended' : 'pending'}`}>{document.status}</span>
            {document.status === 'pending' && !document.approved_at && <button className="secondary-button" type="button" disabled={busy} onClick={() => void approveDocument(document.id)}>Approve & index</button>}
          </div>
        </article>)}
      </div>}
    </section>
  </>;
}

function McpToolDefaults() {
  const [policy, setPolicy] = useState<'all_discovered' | 'none_selected'>('all_discovered');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    void adminApi<{ new_tool_policy: 'all_discovered' | 'none_selected' }>('/system/mcp-settings')
      .then((result) => {
        if (!result.success || !result.data) { setError(result.message ?? 'MCP defaults could not be loaded.'); return; }
        setPolicy(result.data.new_tool_policy);
      }).catch(() => setError('MCP defaults could not be loaded.')).finally(() => setLoading(false));
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    const result = await adminApi<{ new_tool_policy: 'all_discovered' | 'none_selected' }>('/system/mcp-settings', {
      method: 'PUT', body: JSON.stringify({ policy }),
    });
    setSaving(false);
    if (!result.success) { setError(result.message ?? 'MCP defaults could not be saved.'); return; }
    setNotice('Default tool selection policy saved. Existing tenant tool choices were not changed.');
  }
  return <section className="panel"><PanelTitle title="Default MCP tool permissions" />
    <p className="form-footnote">This root policy applies only when a connection is first tested or when GIS reports a new tool. Re-testing never restores a tool a tenant administrator has unchecked.</p>
    {loading ? <p role="status">Loading MCP defaults…</p> : <form className="mcp-default-policy" onSubmit={save}>
      <label><input type="radio" name="mcp-new-tool-policy" value="all_discovered" checked={policy === 'all_discovered'} onChange={() => setPolicy('all_discovered')} /> Select all newly discovered tools <small>Current default. Includes read and write tools; tenant administrators can uncheck any tool.</small></label>
      <label><input type="radio" name="mcp-new-tool-policy" value="none_selected" checked={policy === 'none_selected'} onChange={() => setPolicy('none_selected')} /> Select none <small>Tenant administrators must explicitly enable each tool.</small></label>
      <button className="primary-button compact" disabled={saving || loading}>{saving ? 'Saving…' : 'Save root policy'}</button>
    </form>}
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status">{notice}</p>}
  </section>;
}

function RuntimeSettings() {
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [conversationHistoryEnabled, setConversationHistoryEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    void adminApi<Record<string, unknown> & { procurement_conversation_history_enabled: boolean }>('/system/config').then((result) => {
      setSettings(result.data ?? null);
      setConversationHistoryEnabled(result.data?.procurement_conversation_history_enabled ?? true);
      if (!result.success) setError(result.message ?? 'Runtime settings could not be loaded.');
    }).catch(() => setError('Runtime settings could not be loaded.'));
  }, []);
  async function saveConversationSetting() {
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await adminApi<{ conversation_history_enabled: boolean }>('/system/procurement-settings', {
        method: 'PUT', body: JSON.stringify({ conversation_history_enabled: conversationHistoryEnabled }),
      });
      if (!result.success || !result.data) throw new Error(result.message ?? 'The procurement setting could not be saved.');
      setConversationHistoryEnabled(result.data.conversation_history_enabled);
      setNotice('Procurement conversation setting saved. It applies to the next request.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The procurement setting could not be saved.');
    } finally { setSaving(false); }
  }
  if (!settings) return <div className="panel"><Empty text={error || 'Loading deployment settings…'} /></div>;
  const deploymentSettings = Object.entries(settings).filter(([key]) => key !== 'procurement_conversation_history_enabled');
  return <>
    <section className="panel procurement-history-setting">
      <div className="panel-title"><h2>Procurement conversation context</h2><span className={`status-pill ${conversationHistoryEnabled ? 'active' : 'pending'}`}>{conversationHistoryEnabled ? 'Enabled' : 'Disabled'}</span></div>
      <p className="form-footnote">When enabled, follow-up prompts include earlier messages so FaroAI can keep their context. Turn it off to send each prompt without previous conversation history and reduce input-token usage. GIS lookups still run for every new request.</p>
      <label className="runtime-setting-toggle"><input type="checkbox" checked={conversationHistoryEnabled} onChange={(event) => { setConversationHistoryEnabled(event.target.checked); setNotice(''); }} disabled={saving} /><span><b>Include conversation history in procurement prompts</b><small>Applies to the next procurement request. Existing GIS result filtering stays local and does not use AI tokens.</small></span></label>
      <button className="soft-button" type="button" onClick={() => void saveConversationSetting()} disabled={saving || !settings}>{saving ? 'Saving…' : 'Save setting'}</button>
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status">{notice}</p>}
    </section>
    <section className="settings-grid">{deploymentSettings.map(([key, value]) => <article className="setting-card" key={key}><span>{key.replaceAll('_', ' ')}</span><b>{String(value)}</b></article>)}</section>
  </>;
}

type ProductImageEmbeddingModelOption = {
  model_id: string;
  provider: string;
  display_name: string;
  default_vector_dimension: number;
  recommendation: string;
  description: string;
};

type ProductImageProviderReadiness = {
  name: string;
  ready: boolean;
  enabled: boolean;
  credential_saved: boolean;
  model_discovered: boolean;
  pricing_present: boolean;
  embedding_input_usd_per_million_tokens: number | null;
  max_embedding_input_usd_per_million_tokens: number;
  image_usd_per_image: number | null;
  max_image_usd_per_image: number;
  embedding_input_price_available: boolean;
  within_embedding_input_cap: boolean;
  image_price_available: boolean;
  within_image_cap: boolean;
  price_verified: boolean;
};

function ProductImageEmbeddingModelSettings() {
  const [models, setModels] = useState<ProductImageEmbeddingModelOption[]>([]);
  const [providerReadiness, setProviderReadiness] = useState<ProductImageProviderReadiness[]>([]);
  const [openrouterReady, setOpenrouterReady] = useState(false);
  const [selectedModel, setSelectedModel] = useState('');
  const [savedModel, setSavedModel] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void adminApi<{ selected_model: string | null; models: ProductImageEmbeddingModelOption[]; openrouter_ready: boolean; provider_readiness: ProductImageProviderReadiness[] }>('/system/product-image-embedding-model')
      .then((result) => {
        if (!active) return;
        if (!result.success || !result.data) throw new Error(result.message ?? 'Embedding model settings could not be loaded.');
        const current = result.data.selected_model ?? '';
        setModels(result.data.models ?? []);
        setProviderReadiness(result.data.provider_readiness ?? []);
        setOpenrouterReady(result.data.openrouter_ready === true);
        setSelectedModel(current);
        setSavedModel(current);
      })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Embedding model settings could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function saveModel() {
    if (!selectedModel || selectedModel === savedModel) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await adminApi<{ selected_model: string; configuration_only: boolean }>('/system/product-image-embedding-model', {
        method: 'PUT', body: JSON.stringify({ model_id: selectedModel }),
      });
      if (!result.success || !result.data) throw new Error(result.message ?? 'The embedding model preference could not be saved.');
      setSavedModel(result.data.selected_model);
      setSelectedModel(result.data.selected_model);
      setNotice('Embedding model preference saved. This does not start indexing or call the model.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The embedding model preference could not be saved.');
    } finally { setSaving(false); }
  }

  const selected = models.find((model) => model.model_id === selectedModel);
  return <section className="panel product-image-embedding-setting">
    <div className="panel-title"><h2>Product image embedding model</h2><span className="status-pill pending">Configuration only</span></div>
    <p className="form-footnote">Choose one fixed model for the shared product-image collection. This is a platform-wide preference; Jev will not choose a different embedding model per request or tenant. The OpenRouter API key is configured separately under <b>AI providers</b>.</p>
    {loading ? <p role="status">Loading embedding model options…</p> : <>
      <label className="product-image-embedding-select">Embedding model
        <select value={selectedModel} onChange={(event) => { setSelectedModel(event.target.value); setNotice(''); }} disabled={saving}>
          <option value="">Choose a model</option>
          {models.map((model) => <option key={model.model_id} value={model.model_id}>{model.display_name} — {model.provider} ({model.recommendation})</option>)}
        </select>
      </label>
      {selected && <div className="product-image-embedding-details"><b>{selected.provider} · <code>{selected.model_id}</code></b><p>Default vector dimension: {selected.default_vector_dimension}. {selected.description}</p></div>}
      {selected && <div className={`product-image-embedding-readiness ${openrouterReady ? 'ready' : 'blocked'}`} role="status">
        <b>OpenRouter: {openrouterReady ? 'ready for this model' : 'setup required'}</b>
        {providerReadiness.length === 0 ? <p>No OpenRouter provider connection found. Open <b>AI providers</b>, add the API key, and save the connection.</p> : <ul>{providerReadiness.map((provider) => <li key={provider.name}>
          <b>{provider.name}</b>: {provider.ready ? 'ready' : [
            !provider.enabled && 'enable the connection',
            !provider.credential_saved && 'save its API key',
            !provider.model_discovered && 'refresh the OpenRouter model and embedding catalogs',
          (provider.model_discovered && (!provider.pricing_present || !provider.embedding_input_price_available || !provider.image_price_available || !provider.price_verified)) && 'refresh the catalog to sync recent image and embedding-text prices for this model',
          (provider.pricing_present && provider.embedding_input_price_available && provider.price_verified && !provider.within_embedding_input_cap) && 'raise the product-embedding text price cap to cover the listed input rate',
            (provider.pricing_present && provider.image_price_available && provider.price_verified && !provider.within_image_cap) && 'raise the maximum image price cap to cover the listed price',
          ].filter(Boolean).join('; ')}
          {typeof provider.embedding_input_usd_per_million_tokens === 'number' && ` · text input $${provider.embedding_input_usd_per_million_tokens}/1M tokens (cap $${provider.max_embedding_input_usd_per_million_tokens}/1M)`}
          {typeof provider.image_usd_per_image === 'number' && ` · image $${provider.image_usd_per_image}/image (cap $${provider.max_image_usd_per_image}/image)`}
        </li>)}</ul>}
        <p>To configure it: go to <b>AI providers</b>, set the separate product-embedding text input cap and image price cap, save, then click <b>Refresh catalog</b>. Return here after the provider lists recent verified prices within both caps.</p>
      </div>}
      <p className="product-image-embedding-warning"><b>Provider checks apply before dispatch.</b> Tenant image reindex uses this selected OpenRouter model only when its connection, recent verified image and text-input prices, and both separate caps are valid. Chat token limits do not control product embedding. Saving this preference never sends an image. Reindexing starts only when a tenant administrator previews the catalog and confirms Start; changing models creates a separate versioned Qdrant collection.</p>
      <button className="soft-button" type="button" onClick={() => void saveModel()} disabled={saving || !selectedModel || selectedModel === savedModel}>{saving ? 'Saving…' : 'Save model preference'}</button>
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status">{notice}</p>}
    </>}
  </section>;
}

type ProductImageTagModelOption = {
  model_id: string;
  provider: string;
  display_name: string;
  recommendation: string;
  description: string;
};

type ProductImageTagProviderReadiness = {
  name: string;
  ready: boolean;
  enabled: boolean;
  credential_saved: boolean;
  model_discovered: boolean;
  input_usd_per_million_tokens: number | null;
  output_usd_per_million_tokens: number | null;
  max_input_usd_per_million_tokens: number;
  max_output_usd_per_million_tokens: number;
  input_price_available: boolean;
  output_price_available: boolean;
  within_input_cap: boolean;
  within_output_cap: boolean;
  price_verified: boolean;
};

function ProductImageTagModelSettings() {
  const [models, setModels] = useState<ProductImageTagModelOption[]>([]);
  const [providerReadiness, setProviderReadiness] = useState<ProductImageTagProviderReadiness[]>([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [savedModel, setSavedModel] = useState('');
  const [openrouterReady, setOpenrouterReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void adminApi<{ selected_model: string | null; models: ProductImageTagModelOption[]; openrouter_ready: boolean; provider_readiness: ProductImageTagProviderReadiness[] }>('/system/product-image-tag-model')
      .then((result) => {
        if (!active) return;
        if (!result.success || !result.data) throw new Error(result.message ?? 'Visual tag model settings could not be loaded.');
        const current = result.data.selected_model ?? '';
        setModels(result.data.models ?? []);
        setProviderReadiness(result.data.provider_readiness ?? []);
        setOpenrouterReady(result.data.openrouter_ready === true);
        setSelectedModel(current);
        setSavedModel(current);
      })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Visual tag model settings could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function saveModel() {
    if (!selectedModel || selectedModel === savedModel) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await adminApi<{ selected_model: string; configuration_only: boolean }>('/system/product-image-tag-model', {
        method: 'PUT', body: JSON.stringify({ model_id: selectedModel }),
      });
      if (!result.success || !result.data) throw new Error(result.message ?? 'The visual tag model preference could not be saved.');
      setSavedModel(result.data.selected_model);
      setSelectedModel(result.data.selected_model);
      setNotice('Visual tag model preference saved. This does not call the model or start indexing.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The visual tag model preference could not be saved.');
    } finally { setSaving(false); }
  }

  const selected = models.find((model) => model.model_id === selectedModel);
  return <section className="panel product-image-embedding-setting">
    <div className="panel-title"><h2>Product image visual tag model</h2><span className="status-pill pending">Configuration only</span></div>
    <p className="form-footnote">This model inspects each product image and creates separate visual tags. The tags are stored per tenant and joined with the GIS metadata text before the selected embedding model builds the searchable vector.</p>
    {loading ? <p role="status">Loading visual tag model options…</p> : <>
      <label className="product-image-embedding-select">Visual tag model
        <select value={selectedModel} onChange={(event) => { setSelectedModel(event.target.value); setNotice(''); }} disabled={saving}>
          <option value="">Choose a model</option>
          {models.map((model) => <option key={model.model_id} value={model.model_id}>{model.display_name} — {model.provider} ({model.recommendation})</option>)}
        </select>
      </label>
      {selected && <div className="product-image-embedding-details"><b>{selected.provider} · <code>{selected.model_id}</code></b><p>{selected.description}</p></div>}
      <div className={`product-image-embedding-readiness ${openrouterReady ? 'ready' : 'blocked'}`} role="status">
        <b>OpenRouter: {openrouterReady ? 'ready for visual tagging' : 'setup required'}</b>
        {!selectedModel && <p>Choose a visual tag model. Reindex preview will not call OpenRouter.</p>}
        {selectedModel && providerReadiness.length === 0 && <p>No OpenRouter provider connection found. Open <b>AI providers</b>, add an API key, set the separate tag input/output price limits, and refresh the catalog.</p>}
        {!!selectedModel && !!providerReadiness.length && <ul>{providerReadiness.map((provider) => <li key={provider.name}>
          <b>{provider.name}</b>: {provider.ready ? 'ready' : [
            !provider.enabled && 'enable the connection',
            !provider.credential_saved && 'save its API key',
            !provider.model_discovered && 'refresh the OpenRouter model catalog',
            (!provider.input_price_available || !provider.output_price_available || !provider.price_verified) && 'refresh recent input/output prices',
            (provider.input_price_available && provider.price_verified && !provider.within_input_cap) && 'raise the product-image tag input cap',
            (provider.output_price_available && provider.price_verified && !provider.within_output_cap) && 'raise the product-image tag output cap',
          ].filter(Boolean).join('; ')}
          {typeof provider.input_usd_per_million_tokens === 'number' && ` · input $${provider.input_usd_per_million_tokens}/1M (cap $${provider.max_input_usd_per_million_tokens}/1M)`}
          {typeof provider.output_usd_per_million_tokens === 'number' && ` · output $${provider.output_usd_per_million_tokens}/1M (cap $${provider.max_output_usd_per_million_tokens}/1M)`}
        </li>)}</ul>}
        <p>Configure the visual tag input/output caps under <b>AI providers</b>, then refresh the provider catalog. Rates are checked again before a tenant starts reindex.</p>
      </div>
      <p className="product-image-embedding-warning"><b>Tags are generated only after Start reindex.</b> Preview remains metadata-only. One tenant reindex credit covers one image tagging-and-embedding attempt. Generated tags describe visible appearance and do not claim gemstone identity, metal composition or purity, brand, price, or stock.</p>
      <button className="soft-button" type="button" onClick={() => void saveModel()} disabled={saving || !selectedModel || selectedModel === savedModel}>{saving ? 'Saving…' : 'Save tag model preference'}</button>
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status">{notice}</p>}
    </>}
  </section>;
}

type LearningCandidate = {
  id: string; question: string; generated_answer: string; preferred_answer: string | null;
  provider: string; model: string; language: string; source_refs: Array<{ kind: string; id: string; label: string }>;
  origin: 'interaction' | 'rag_document'; rag_training_consent: boolean;
  rag_consent: boolean; local_consent: boolean;
  review_status: string; rag_approved: boolean; local_training_approved: boolean;
  rag_status: string; created_at: string; expires_at: string;
};

type LearningDocument = { id: string; title: string; language: string; content_version: string; status: string };

function LearningOperations({ tenants }: { tenants: Tenant[] }) {
  const [tenantId, setTenantId] = useState(tenants[0]?.id ?? '');
  const [candidates, setCandidates] = useState<LearningCandidate[]>([]);
  const [documents, setDocuments] = useState<LearningDocument[]>([]);
  const [selectedDocuments, setSelectedDocuments] = useState<string[]>([]);
  const [settings, setSettings] = useState<{
    local_training_authorized: boolean; local_authorization_reference: string | null;
  } | null>(null);
  const [runtime, setRuntime] = useState<{ deployment_mode: string; tenant_mode: string; local_llm_enabled: boolean } | null>(null);
  const [localReference, setLocalReference] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [promotions, setPromotions] = useState<Record<string, { rag: boolean; local: boolean }>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { if (tenants[0] && !tenantId) setTenantId(tenants[0].id); }, [tenants, tenantId]);
  useEffect(() => { void adminApi<typeof runtime>('/system/config').then((result) => setRuntime(result.data ?? null)); }, []);
  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    setLoading(true); setError('');
    setSettings(null); setCandidates([]); setDocuments([]); setSelectedDocuments([]);
    setPromotions({}); setAnswers({});
    void Promise.all([
      adminApi<{ items: LearningCandidate[] }>(`/tenants/${tenantId}/learning/candidates?limit=50`),
      adminApi<{ local_training_authorized: boolean; local_authorization_reference: string | null }>(`/tenants/${tenantId}/learning/settings`),
      adminApi<{ items: LearningDocument[] }>(`/tenants/${tenantId}/knowledge/documents?limit=100`),
    ]).then(([candidateResult, settingsResult, documentResult]) => {
      if (!active) return;
      setCandidates(candidateResult.data?.items ?? []);
      setSettings(settingsResult.data ?? { local_training_authorized: false, local_authorization_reference: null });
      setDocuments(documentResult.data?.items?.filter((document) => document.status === 'approved') ?? []);
      setSelectedDocuments([]);
      setPromotions({});
      setAnswers({});
      setLocalReference(settingsResult.data?.local_authorization_reference ?? '');
      if (!candidateResult.success || !settingsResult.success || !documentResult.success) setError(candidateResult.message ?? settingsResult.message ?? documentResult.message ?? 'Learning data could not be loaded.');
    }).catch(() => { if (active) setError('Learning data could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId]);

  async function review(candidate: LearningCandidate, reviewStatus: 'approved' | 'rejected') {
    const selected = promotions[candidate.id] ?? {
      rag: candidate.rag_consent,
      local: (candidate.local_consent || candidate.rag_training_consent) && tenantLocalLearningAllowed,
    };
    const result = await adminApi(`/tenants/${tenantId}/learning/candidates/${candidate.id}/review`, {
      method: 'POST', body: JSON.stringify({
        review_status: reviewStatus,
        preferred_answer: reviewStatus === 'approved' ? (answers[candidate.id] ?? candidate.generated_answer) : undefined,
        add_to_rag: reviewStatus === 'approved' && selected.rag,
        add_to_local_training: reviewStatus === 'approved' && selected.local,
      }),
    });
    if (!result.success) { setError(result.message ?? 'Candidate review failed.'); return; }
    setNotice(reviewStatus === 'approved' ? 'Approved. RAG indexing is queued where selected; no model has been fine-tuned.' : 'Candidate rejected.');
    await refreshCandidates();
  }

  async function refreshCandidates() {
    const result = await adminApi<{ items: LearningCandidate[] }>(`/tenants/${tenantId}/learning/candidates?limit=50`);
    if (result.success) setCandidates(result.data?.items ?? []);
  }

  async function saveLearningAuthorization() {
    if (!settings) return;
    setBusy(true); setError(''); setNotice('');
    const result = await adminApi(`/tenants/${tenantId}/learning/settings`, {
      method: 'PUT', body: JSON.stringify({
        local_training_authorized: settings.local_training_authorized, local_authorization_reference: localReference,
      }),
    });
    setBusy(false);
    if (!result.success) { setError(result.message ?? 'Tenant learning authorization could not be saved.'); return; }
    setNotice('Tenant learning authorizations saved.');
  }

  async function generateRagLearningDrafts() {
    if (!selectedDocuments.length) return;
    setBusy(true); setError(''); setNotice('');
    const result = await adminApi<{ draft_count: number; provider: string; model: string }>(`/tenants/${tenantId}/learning/rag/generate`, {
      method: 'POST', body: JSON.stringify({ document_ids: selectedDocuments, questions_per_document: 3 }),
    });
    setBusy(false);
    if (!result.success) { setError(result.message ?? 'RAG learning drafts could not be created.'); return; }
    setNotice(String(result.data?.draft_count ?? 0) + ' draft examples created with ' + (result.data?.provider ?? 'local model') + ' / ' + (result.data?.model ?? '') + '. Review each draft before approving it for fine-tuning.');
    setSelectedDocuments([]);
    await refreshCandidates();
  }

  async function deleteCandidate(candidate: LearningCandidate) {
    setBusy(true); setError('');
    const result = await adminApi(`/tenants/${tenantId}/learning/candidates/${candidate.id}`, { method: 'DELETE' });
    setBusy(false);
    if (!result.success) { setError(result.message ?? 'Candidate could not be deleted.'); return; }
    setNotice('Candidate content and its Qdrant knowledge item were deleted.');
    await refreshCandidates();
  }

  async function exportDataset() {
    const path = `/tenants/${tenantId}/learning/datasets/local/export`;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin${path}`, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string } | null;
        setError(body?.message ?? 'Dataset export failed.'); setBusy(false); return;
      }
      const blob = await response.blob();
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = href;
      anchor.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'faroai-training.jsonl';
      anchor.click(); URL.revokeObjectURL(href);
      setNotice(`Dataset exported (${blob.size.toLocaleString()} bytes). This prepares examples; it does not train model weights.`);
    } catch { setError('Dataset export failed.'); }
    setBusy(false);
  }

  if (!tenants.length) return <div className="panel"><Empty text="Create a tenant before reviewing learning candidates." /></div>;
  const localAvailable = runtime?.local_llm_enabled === true;
  const tenantLocalLearningAllowed = localAvailable && settings?.local_training_authorized === true;

  return <>
    {error && <p className="admin-alert" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status">{notice}</p>}
    <section className="panel learning-policy">
      <div className="learning-toolbar"><label>Tenant<select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setNotice(''); }}>
        {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
      </select></label><div className="learning-export-actions">
        <button className="secondary-button" type="button" disabled={busy || !tenantLocalLearningAllowed} onClick={() => void exportDataset()}>Export this tenant's fine-tuning dataset</button>
        {tenantLocalLearningAllowed && <a className="secondary-button" href="/local-training/train_lora.py" download>Download training runner</a>}
      </div></div>
      {tenantLocalLearningAllowed && <div className="local-training-runner">
        <strong>Run local fine-tuning on a separate workstation</strong>
        <p>Download the runner and its <a href="/local-training/requirements.txt" download>standard Python dependencies</a> or <a href="/local-training/requirements-gemma4.txt" download>Gemma 4 QLoRA dependencies</a>, then follow the <a href="/local-training/README.md" target="_blank" rel="noreferrer">setup guide</a>. This runs outside FaroAI and does not use Qdrant. LM Studio serves the resulting model; it does not train it.</p>
        <small>Gemma 4 text fine-tuning uses a Transformers checkpoint and 4-bit QLoRA, not the GGUF file downloaded for LM Studio. Use an NVIDIA GPU; 24 GB VRAM is the target to try Gemma 4 12B at 512 tokens, not a guarantee for longer sequences. Keep at least 16 GB system RAM and 60 GB free disk, and unload models from LM Studio while training. Training downloads and output stay on the workstation.</small>
      </div>}
      <div className="learning-authorization">
        <label><input type="checkbox" checked={settings?.local_training_authorized ?? false} onChange={(event) => setSettings((current) => current ? { ...current, local_training_authorized: event.target.checked } : current)} />Tenant authorizes its consented interactions and approved RAG knowledge for this tenant's local learning</label>
        <label>Local learning authorization reference<input value={localReference} onChange={(event) => setLocalReference(event.target.value)} maxLength={300} placeholder="Tenant consent record or contract reference" /></label>
        <button className="soft-button" type="button" disabled={busy || !settings} onClick={() => void saveLearningAuthorization()}>Save learning authorization</button>
        <small>Required for tenant-only dataset export and RAG-to-learning. The export stays scoped to this tenant.</small>
      </div>
    </section>
    <section className="panel learning-rag-sources">
      <PanelTitle title="Build learning drafts from approved RAG knowledge" />
      <p className="form-footnote">Select up to 10 approved tenant documents. FaroAI sends them only to this tenant's configured Ollama or LM Studio model to draft grounded question and answer pairs. Review each pair before it can enter a tenant-only dataset.</p>
      {!settings?.local_training_authorized && <p className="form-footnote">Record this tenant's local learning authorization above to enable this action.</p>}
      {documents.length === 0 ? <Empty text="No approved RAG documents are available for this tenant." /> : <div className="learning-document-list">
        {documents.map((document) => <label key={document.id}><input type="checkbox" checked={selectedDocuments.includes(document.id)} disabled={!tenantLocalLearningAllowed || busy || (!selectedDocuments.includes(document.id) && selectedDocuments.length >= 10)} onChange={(event) => setSelectedDocuments((current) => event.target.checked ? [...current, document.id] : current.filter((id) => id !== document.id))} /><span>{document.title}<small>{document.language.toUpperCase()} · {document.content_version}</small></span></label>)}
      </div>}
      <button className="secondary-button" type="button" disabled={busy || !tenantLocalLearningAllowed || !selectedDocuments.length} onClick={() => void generateRagLearningDrafts()}>Draft questions with this tenant's local model</button>
      {!localAvailable && <p className="form-footnote">Local model processing is disabled by deployment configuration. Set FAROAI_LOCAL_LLM_ENABLED=true and configure an approved local provider.</p>}
    </section>
    <section className="learning-candidate-list" aria-busy={loading}>
      {loading ? <div className="panel"><Empty text="Loading learning candidatesâ€¦" /></div> : candidates.length === 0 ? <div className="panel"><Empty text="No pending, consented AI examples for this tenant." /></div> : candidates.map((candidate) => {
        const selected = promotions[candidate.id] ?? {
          rag: candidate.rag_consent,
          local: (candidate.local_consent || candidate.rag_training_consent) && tenantLocalLearningAllowed,
        };
        return <article className="panel learning-candidate" key={candidate.id}>
          <div className="learning-candidate-head"><div><p className="eyebrow">{candidate.provider} Â· {candidate.model} Â· {candidate.language.toUpperCase()}</p><h2>{candidate.question}</h2></div><span className="status-pill pending">review</span></div>
          <div className="learning-consent-badges"><span className={(candidate.rag_consent || candidate.rag_training_consent) ? 'consent-on' : 'consent-off'}>{candidate.origin === 'rag_document' ? 'Tenant RAG source authorized' : candidate.rag_consent ? 'Customer opted into knowledge improvement' : 'Knowledge improvement not consented'}</span><span className={(candidate.local_consent || candidate.rag_training_consent) ? 'consent-on' : 'consent-off'}>{candidate.rag_training_consent ? 'Tenant authorized RAG learning' : candidate.local_consent ? 'Customer opted into local learning' : 'Local learning not consented'}</span></div>
          <label className="learning-answer">Reviewed answer<textarea value={answers[candidate.id] ?? candidate.preferred_answer ?? candidate.generated_answer} onChange={(event) => setAnswers((current) => ({ ...current, [candidate.id]: event.target.value }))} maxLength={8000} rows={4} /></label>
          {candidate.source_refs.length > 0 && <p className="form-footnote">Sources: {candidate.source_refs.map((source) => source.label || source.id).join(', ')}</p>}
          <div className="learning-promotions">
            <label><input type="checkbox" checked={selected.rag} disabled={!candidate.rag_consent} onChange={(event) => setPromotions((current) => ({ ...current, [candidate.id]: { ...selected, rag: event.target.checked } }))} />Add reviewed answer to tenant Qdrant search</label>
            <label><input type="checkbox" checked={selected.local} disabled={!(candidate.local_consent || candidate.rag_training_consent) || !tenantLocalLearningAllowed} onChange={(event) => setPromotions((current) => ({ ...current, [candidate.id]: { ...selected, local: event.target.checked } }))} />Include as this tenant's local fine-tuning example</label>
          </div>
          <p className="learning-expiry">Captured {new Date(candidate.created_at).toLocaleString()} Â· expires {new Date(candidate.expires_at).toLocaleDateString()} if not reviewed Â· Qdrant status: {candidate.rag_status}</p>
          <div className="learning-actions"><button className="primary-button compact" type="button" disabled={busy || (!selected.rag && !selected.local)} onClick={() => { setBusy(true); setError(''); void review(candidate, 'approved').finally(() => setBusy(false)); }}>Approve selected use</button><button className="soft-button" type="button" disabled={busy} onClick={() => { setBusy(true); setError(''); void review(candidate, 'rejected').finally(() => setBusy(false)); }}>Reject</button><button className="danger-button" type="button" disabled={busy} onClick={() => void deleteCandidate(candidate)}>Delete</button></div>
        </article>;
      })}
    </section>
    <p className="form-footnote">Customer consent comes from the tenant's separate site and is never preselected there. If a customer opted in, the local-learning choice is preselected here for review. Tenant authorization is separate, and manual review is still required. Draft generation and dataset export do not change model weights.</p>
  </>;
}
