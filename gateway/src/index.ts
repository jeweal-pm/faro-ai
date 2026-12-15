import { serve } from '@hono/node-server';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { randomUUID, randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { open as openFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { z } from 'zod';
import { artifactActorHash, artifactSchema, artifactValidationMessage } from './artifact-security.js';
import { adminRoutes, tenantMcpRoutes, resolveTenantSessionRequest, resolvePromptMapping, jevDecisionApiKey, mcpConnectionsForTenant, modelCandidatesForTenant, reserveModelCredit, settleModelCredit, productImageReindexWorkerContext, dispatchProductImageEmbedding, embedProductSearchImage, embedProductSearchText, type AdminVariables } from './admin.js';
import { cleanupExpiredDocumentSources, createDocumentImportRoutes } from './document-import.js';
const env = z.object({
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    PYTHON_SERVICE_URL: z.string().url(),
    FAROAI_INTERNAL_SECRET: z.string().min(32),
    API_KEY_PEPPER: z.string().min(32),
    MAX_BODY_BYTES: z.coerce.number().int().positive().default(32_768),
    FAROAI_ARTIFACT_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
    FAROAI_ARTIFACT_ROOT: z.string().default('/var/faroai/artifacts'),
    FAROAI_DOCUMENT_IMPORT_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
    FAROAI_DOCUMENT_IMPORT_ROOT: z.string().default('/var/faroai/document-import/source'),
    FAROAI_DOCUMENT_PREVIEW_ROOT: z.string().default('/var/faroai/document-import/previews'),
    FAROAI_DOCUMENT_IMPORT_ENCRYPTION_KEY: z.string().default(''),
    FAROAI_TENANT_MODE: z.enum(['multi', 'single']).default('multi'),
    FAROAI_SINGLE_TENANT_ID: z.string().default(''),
    FAROAI_DEPLOYMENT_MODE: z.enum(['hosted', 'self_hosted']).default('hosted'),
    FAROAI_LOCAL_LLM_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
    MCP_ALLOWED_HOSTS: z.string().default(''),
}).parse(process.env);
if (env.FAROAI_TENANT_MODE === 'single' && !z.string().uuid().safeParse(env.FAROAI_SINGLE_TENANT_ID).success) {
    throw new Error('FAROAI_SINGLE_TENANT_ID must be a valid UUID in single-tenant mode.');
}
const pool = new Pool({ connectionString: env.DATABASE_URL, max: 10, idleTimeoutMillis: 30_000 });
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: true });
if (env.FAROAI_TENANT_MODE === 'single') {
  const result = await pool.query<{ active_count: string; configured_is_active: boolean | null }>(
    `SELECT count(*)::text AS active_count,bool_or(id=$1::uuid) AS configured_is_active
       FROM tenants WHERE status='active'`,
    [env.FAROAI_SINGLE_TENANT_ID],
  );
  if (result.rows[0]?.active_count !== '1' || result.rows[0]?.configured_is_active !== true) {
    throw new Error('Single-tenant mode requires exactly the configured active tenant in PostgreSQL.');
  }
}
type AuthContext = { tenant: { id: string; consent_version: number }; scopes: string[]; apiKeyId: string; actorId: string; clientCredentialId?: string | null; consent: { ai_chat: boolean; ai_improve: boolean; ai_training_local: boolean; ai_training_shared: boolean }; exportRequested: boolean };
type Variables = AdminVariables & { auth: AuthContext };
const app = new Hono<{ Variables: Variables }>();
const api = new Hono<{ Variables: Variables }>();
const chatSchema = z.object({
    message: z.string().trim().min(1).max(500),
    image_base64: z.string().max(2_000_000).optional(),
    image_media_type: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(1500) })).max(8).default([]),
    state: z.record(z.unknown()).default({}),
}).strict().refine((value) => Boolean(value.image_base64) === Boolean(value.image_media_type), { message: 'Image data and media type must be provided together.' });
const mobilePromptCandidatesSchema = z.object({
    text: z.string().trim().min(1).max(500),
    transcript_alternatives: z.array(z.object({
        text: z.string().trim().min(1).max(500),
        asr_confidence: z.number().min(0).max(1).optional(),
    }).strict()).max(5).default([]),
    locale: z.string().regex(/^(?:en|th)(?:-[A-Za-z0-9]{2,8})*$/).default('en'),
    ai_chat_consent: z.literal(true),
    request_id: z.string().uuid().optional(),
}).strict();
const mobilePromptExecuteSchema = z.object({
    candidate_id: z.string().regex(/^[A-Za-z0-9_-]{32}$/),
    page: z.number().int().min(1).max(10_000).default(1),
    page_size: z.number().int().min(1).max(100).default(25),
}).strict();
const procurementAnalysisSchema = z.object({
    operation: z.enum(['count_lines', 'count_orders', 'sum', 'average', 'minimum', 'maximum']),
    field: z.enum(['quantity', 'unit_price', 'line_total']),
    language: z.enum(['en', 'th']),
    orders: z.array(z.object({
      line_count: z.number().int().min(0).max(500),
      lines: z.array(z.object({
        quantity: z.number().finite().nullable(),
        unit_price: z.number().finite().nullable(),
        line_total: z.number().finite().nullable(),
      }).strict()).max(500),
    }).strict()).min(1).max(10),
}).strict().refine((value) => value.orders.reduce((total, order) => total + order.lines.length, 0) <= 500);
const feedbackSchema = z.object({
    rating: z.enum(['up', 'down']),
    intent: z.string().regex(/^[a-z]{1,12}$/).default('other'),
    lang: z.enum(['en', 'th', 'fr']).default('en'),
    question: z.string().max(500).optional(),
}).strict();
const indexSchema = z.object({
    source_id: z.string().uuid(),
    source_version: z.string().min(1).max(120),
    documents: z.array(z.object({
        id: z.string().min(1).max(200),
        title: z.string().min(1).max(300),
        text: z.string().min(1).max(100_000),
        language: z.enum(['en', 'th', 'fr']).default('en'),
        content_version: z.string().min(1).max(120),
    }).strict()).min(1).max(100),
}).strict();
const sourceSchema = z.object({
    name: z.string().trim().min(1).max(120),
    mode: z.enum(['indexed', 'live']),
    allowed_resources: z.array(z.string().regex(/^[A-Za-z0-9_.:-]{1,100}$/)).max(50).default([]),
    allowed_tools: z.array(z.string().regex(/^[A-Za-z0-9_.:-]{1,100}$/)).max(50).default([]),
    refresh_seconds: z.number().int().min(60).max(2_592_000).nullable().default(null),
    endpoint_secret_ref: z.string().regex(/^tenant\/[0-9a-f-]{36}\/mcp\/[A-Za-z0-9_.-]{1,80}$/).nullable().default(null),
}).strict().refine((value) => value.mode !== 'indexed' || value.refresh_seconds !== null, { message: 'indexed sources need a refresh interval' });
const catalogueSchema = z.object({
    catalogue_version: z.string().min(1).max(120),
    products: z.array(z.object({
        id: z.string().min(1).max(200),
        sku: z.string().min(1).max(120),
        name: z.string().min(1).max(300),
        path: z.string().max(500).nullable().default(null),
        image: z.string().max(1000).nullable().default(null),
        product_type: z.string().max(80).nullable().default(null),
        metal: z.string().max(120).nullable().default(null),
        metal_karat: z.string().max(40).nullable().default(null),
        metal_color: z.string().max(80).nullable().default(null),
        stone_type: z.string().max(120).nullable().default(null),
        stone_shape: z.string().max(80).nullable().default(null),
        stone_carat: z.number().nonnegative().max(1000).nullable().default(null),
        price: z.number().nonnegative().max(1_000_000_000).nullable().default(null),
        currency: z.string().regex(/^[A-Z]{3}$/).default('USD'),
        weight: z.number().nonnegative().max(1_000_000).nullable().default(null),
        availability: z.string().max(80).nullable().default(null),
        search_text: z.string().max(4000).nullable().default(null),
        summary: z.string().max(2000).nullable().default(null),
    }).strict()).max(100).default([]),
    deleted_product_ids: z.array(z.string().min(1).max(200)).max(100).default([]),
}).strict().refine((value) => value.products.length > 0 || value.deleted_product_ids.length > 0, { message: 'At least one product upsert or deletion is required.' })
  .refine((value) => new Set(value.products.map((product) => product.id)).size === value.products.length, { message: 'Product IDs must be unique in a sync batch.' })
  .refine((value) => !value.products.some((product) => value.deleted_product_ids.includes(product.id)), { message: 'A product cannot be upserted and deleted in the same batch.' });
const fail = (c: Context<{ Variables: Variables }>, status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 502 | 503, code: string, message: string) => c.json({ success: false, error: code, message, correlation_id: c.get('correlationId') ?? randomUUID() }, status);
app.use('*', async (c, next) => {
    const correlationId = c.req.header('x-correlation-id');
    c.set('correlationId', correlationId && /^[A-Za-z0-9._-]{8,80}$/.test(correlationId) ? correlationId : randomUUID());
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    await next();
});
app.get('/health/live', (c) => c.json({ success: true, service: 'faroai-api' }));
app.get('/health/ready', async (c) => {
    try {
        await pool.query('SELECT 1');
        if (redis.status === 'wait')
            await redis.connect();
        await redis.ping();
        return c.json({ success: true, service: 'faroai-api' });
    }
    catch {
        return fail(c, 503, 'not_ready', 'Service dependencies are unavailable.');
    }
});
async function readSignedWorkerRequest(c: Context, maxBytes: number) {
    const declaredLength = Number(c.req.header('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return { error: 'too_large' as const };
    const reader = c.req.raw.body?.getReader();
    if (!reader) return { error: 'invalid_request' as const };
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
        while (true) {
            const part = await reader.read();
            if (part.done) break;
            total += part.value.byteLength;
            if (total > maxBytes) { await reader.cancel(); return { error: 'too_large' as const }; }
            chunks.push(part.value);
        }
    } finally { reader.releaseLock(); }
    const raw = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
    const timestamp = c.req.header('x-faroai-timestamp') ?? '';
    const signature = c.req.header('x-faroai-signature') ?? '';
    if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)
        || Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return { error: 'unauthorized' as const };
    const expected = createHmac('sha256', env.FAROAI_INTERNAL_SECRET).update(`${timestamp}.${raw}`).digest();
    const submitted = Buffer.from(signature, 'hex');
    if (submitted.length !== expected.length || !timingSafeEqual(submitted, expected)) return { error: 'unauthorized' as const };
    try { return { data: JSON.parse(raw) as Record<string, unknown> }; }
    catch { return { error: 'invalid_request' as const }; }
}
function validProductImageBytes(mediaType: string, imageBase64: string): Buffer | null {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mediaType) || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) return null;
    const bytes = Buffer.from(imageBase64, 'base64');
    if (!bytes.length || bytes.length > 8 * 1024 * 1024 || bytes.toString('base64').replace(/=+$/, '') !== imageBase64.replace(/=+$/, '')) return null;
    const valid = mediaType === 'image/jpeg' ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : mediaType === 'image/png' ? bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
            : bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    return valid ? bytes : null;
}
app.post('/internal/v1/product-image-reindex/context', async (c) => {
    const signed = await readSignedWorkerRequest(c, 16 * 1024);
    if ('error' in signed) return fail(c, signed.error === 'too_large' ? 413 : 401, typeof signed.error === 'string' ? signed.error : 'invalid_request', 'The internal worker request is invalid.');
    const body = z.object({ tenant_id: z.string().uuid(), job_id: z.string().uuid() }).strict().safeParse(signed.data);
    if (!body.success) return fail(c, 400, 'invalid_request', 'The internal worker request is invalid.');
    try {
        const result = await productImageReindexWorkerContext(body.data.tenant_id, body.data.job_id);
        if (!result) return fail(c, 409, 'image_job_unavailable', 'The image reindex job is unavailable.');
        return c.json({ success: true, data: result });
    } catch {
        return fail(c, 503, 'image_job_configuration_unavailable', 'The image reindex configuration is unavailable.');
    }
});
app.post('/internal/v1/product-image-search/embed', async (c) => {
    const signed = await readSignedWorkerRequest(c, 2_100_000);
    if ('error' in signed) return fail(c, signed.error === 'too_large' ? 413 : 401, typeof signed.error === 'string' ? signed.error : 'invalid_request', 'The internal worker request is invalid.');
    const body = z.object({ tenant_id: z.string().uuid(), embedding_model: z.string().min(1).max(100),
        media_type: z.enum(['image/jpeg','image/png','image/webp']), image_base64: z.string().min(1).max(2_000_000) }).strict().safeParse(signed.data);
    if (!body.success || !validProductImageBytes(body.data.media_type, body.data.image_base64))
        return fail(c, 400, 'invalid_image', 'The reference image is invalid or too large.');
    try {
        const result = await embedProductSearchImage(body.data.tenant_id, body.data.embedding_model, body.data.media_type, body.data.image_base64);
        return c.json({ success: true, data: result });
    } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (code === 'image_search_index_unavailable')
            return fail(c, 409, code, 'This tenant has no indexed products for the selected image model.');
        if (code === 'image_search_model_changed')
            return fail(c, 409, code, 'The configured image search model changed. Reindex this tenant before searching by image.');
        if (code === 'image_embedding_provider_unavailable')
            return fail(c, 503, code, 'The selected OpenRouter image embedding provider is unavailable.');
        return fail(c, 502, 'image_embedding_failed_after_dispatch', 'The reference image could not be embedded after it was sent to the provider.');
    }
});
app.post('/internal/v1/product-image-search/embed-text', async (c) => {
    const signed = await readSignedWorkerRequest(c, 16 * 1024);
    if ('error' in signed) return fail(c, signed.error === 'too_large' ? 413 : 401, typeof signed.error === 'string' ? signed.error : 'invalid_request', 'The internal text embedding request is invalid.');
    const body = z.object({ tenant_id: z.string().uuid(), embedding_model: z.string().min(1).max(100),
        query: z.string().trim().min(1).max(500) }).strict().safeParse(signed.data);
    if (!body.success) return fail(c, 400, 'invalid_request', 'The internal text embedding request is invalid.');
    try {
        const result = await embedProductSearchText(body.data.tenant_id, body.data.embedding_model, body.data.query);
        return c.json({ success: true, data: result });
    } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (['image_search_index_unavailable', 'image_search_model_changed'].includes(code))
            return fail(c, 409, code, 'This tenant has no current image index for the selected model.');
        if (code === 'image_text_embedding_provider_unavailable')
            return fail(c, 503, code, 'The selected OpenRouter text embedding provider is unavailable or exceeds its configured input-price cap.');
        return fail(c, 502, 'image_text_embedding_failed_after_dispatch', 'The product search text could not be embedded after it was sent to the provider.');
    }
});
app.post('/internal/v1/product-image-reindex/embed', async (c) => {
    const signed = await readSignedWorkerRequest(c, 11 * 1024 * 1024);
    if ('error' in signed) return fail(c, signed.error === 'too_large' ? 413 : 401, typeof signed.error === 'string' ? signed.error : 'invalid_request', 'The internal worker request is invalid.');
    const body = z.object({ tenant_id: z.string().uuid(), job_id: z.string().uuid(), item_id: z.string().uuid(),
        media_type: z.enum(['image/jpeg','image/png','image/webp']), image_base64: z.string().min(1).max(11_200_000),
        correlation_id: z.string().regex(/^[A-Za-z0-9._-]{8,80}$/) }).strict().safeParse(signed.data);
    if (!body.success || !validProductImageBytes(body.data.media_type, body.data.image_base64))
        return fail(c, 400, 'invalid_image', 'The catalog image is invalid or too large.');
    try {
        const result = await dispatchProductImageEmbedding(body.data.tenant_id, body.data.job_id, body.data.item_id,
            body.data.media_type, body.data.image_base64, body.data.correlation_id);
        return c.json({ success: true, data: result });
    } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (['image_job_unavailable','image_item_already_dispatched','image_credit_reservation_missing'].includes(code))
            return fail(c, 409, code, 'The image reindex item is no longer eligible for processing.');
        if (code === 'image_embedding_provider_unavailable' || code === 'image_tag_provider_unavailable')
            return fail(c, 503, code, 'The selected OpenRouter image model is not available within the current provider settings.');
        if (code === 'image_tag_generation_failed_after_dispatch')
            return fail(c, 502, 'image_tag_generation_failed', 'Visual tags could not be generated after the image was sent to OpenRouter.');
        if (code === 'image_tag_response_invalid')
            return fail(c, 502, 'image_tag_response_invalid', 'OpenRouter returned visual tags in an unsupported format.');
        if (code === 'image_embedding_failed_after_dispatch')
            return fail(c, 502, 'image_embedding_failed', 'The image embedding request failed after the image was sent to OpenRouter.');
        if (code === 'image_embedding_response_invalid')
            return fail(c, 502, 'image_embedding_response_invalid', 'OpenRouter returned an unsupported image embedding response.');
        return fail(c, 502, 'image_pipeline_failed', 'Image tagging or embedding could not be completed after dispatch.');
    }
});
api.post('/oauth/token', async (c) => {
    c.header('Cache-Control', 'no-store');
    c.header('Pragma', 'no-cache');
    if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('application/x-www-form-urlencoded'))
        return fail(c, 400, 'invalid_client_request', 'Submit token requests as application/x-www-form-urlencoded.');
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > 8192) return fail(c, 413, 'too_large', 'The token request is too large.');
    const fields = new URLSearchParams(raw);
    const grantType = fields.get('grant_type') ?? '';
    const clientId = fields.get('client_id') ?? '';
    const clientSecret = fields.get('client_secret') ?? '';
    const requestedScopeText = fields.get('scope');
    if (grantType !== 'client_credentials' || !/^fai_client_[A-Za-z0-9_-]{20,80}$/.test(clientId)
        || !/^fai_secret_[A-Za-z0-9_-]{32,100}$/.test(clientSecret))
        return fail(c, 400, 'invalid_client_request', 'Use the client_credentials grant with a valid client ID and secret.');
    const rateKey = `oauth:client:${createHash('sha256').update(clientId).digest('hex')}`;
    try {
        const attempts = await redis.incr(rateKey);
        if (attempts === 1) await redis.expire(rateKey, 900);
        if (attempts > 20) return fail(c, 429, 'rate_limited', 'Too many token requests. Try again later.');
    } catch { return fail(c, 503, 'auth_unavailable', 'Token issuance is temporarily unavailable.'); }
    const result = await pool.query(`SELECT c.id,c.tenant_id,c.client_secret_hash,c.scopes,t.status
      FROM tenant_app_credentials c JOIN tenants t ON t.id=c.tenant_id
      WHERE c.client_id=$1 AND c.revoked_at IS NULL`, [clientId]);
    const credential = result.rows[0];
    const submittedHash = createHmac('sha256', env.API_KEY_PEPPER).update(clientSecret).digest();
    const validHash = credential?.client_secret_hash;
    const secretValid = Buffer.isBuffer(validHash) && validHash.length === submittedHash.length
        && timingSafeEqual(validHash, submittedHash);
    if (!credential || credential.status !== 'active' || !secretValid)
        return fail(c, 401, 'invalid_client', 'The client credentials are invalid or revoked.');
    if (env.FAROAI_TENANT_MODE === 'single' && credential.tenant_id !== env.FAROAI_SINGLE_TENANT_ID)
        return fail(c, 403, 'tenant_disabled', 'This deployment is restricted to its configured tenant.');
    const allowedScopes: string[] = Array.isArray(credential.scopes) ? credential.scopes : [];
    const requestedScopes = requestedScopeText?.trim() ? requestedScopeText.trim().split(/\s+/) : allowedScopes;
    if (requestedScopes.some((scope) => !allowedScopes.includes(scope)))
        return fail(c, 400, 'invalid_scope', 'The requested scope is not allowed for this client.');
    const accessToken = `fai_${randomBytes(32).toString('base64url')}`;
    const tokenHash = createHash('sha256').update(env.API_KEY_PEPPER).update(accessToken).digest();
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`INSERT INTO api_keys(tenant_id,key_hash,label,scopes,client_credential_id,expires_at)
          VALUES($1,$2,$3,$4,$5,now()+interval '1 hour')`,
        [credential.tenant_id, tokenHash, `OAuth ${clientId.slice(-8)}`, requestedScopes, credential.id]);
        await client.query('UPDATE tenant_app_credentials SET last_used_at=now() WHERE id=$1', [credential.id]);
        await client.query(`INSERT INTO audit_events(tenant_id,correlation_id,actor_email,actor_kind,action,resource_type,resource_id,metadata)
          VALUES($1,$2,$3,'tenant_api','tenant.app_credential.token_issued','tenant_app_credential',$4,$5)`,
        [credential.tenant_id, c.get('correlationId'), clientId, credential.id, JSON.stringify({ scopes: requestedScopes, expires_in_seconds: 3600 })]);
        await client.query('COMMIT');
        await redis.del(rateKey).catch(() => undefined);
        return c.json({ success: true, data: { access_token: accessToken, token_type: 'Bearer', expires_in: 3600, scope: requestedScopes.join(' '), tenant_id: credential.tenant_id }, correlation_id: c.get('correlationId') });
    } catch {
        await client.query('ROLLBACK').catch(() => undefined);
        return fail(c, 503, 'token_unavailable', 'An access token could not be issued.');
    } finally { client.release(); }
});
const authenticate: MiddlewareHandler<{ Variables: Variables }> = async (c, next) => {
    const authorization = c.req.header('authorization') ?? '';
    const match = /^Bearer (fai_[A-Za-z0-9_-]{32,})$/.exec(authorization);
    if (!match) {
        const path = c.req.path.replace(/^\/v1/, '');
        const documentRead = c.req.method === 'GET' && (path === '/document-types'
            || /^\/document-imports\/[0-9a-f-]{36}$/i.test(path)
            || /^\/document-imports\/[0-9a-f-]{36}\/preview\/[1-9][0-9]{0,1}$/i.test(path));
        const documentWrite = (c.req.method === 'POST' && (path === '/document-imports' || /^\/document-imports\/[0-9a-f-]{36}\/procurement$/i.test(path)))
            || (c.req.method === 'PATCH' && /^\/document-imports\/[0-9a-f-]{36}\/draft$/i.test(path))
            || (c.req.method === 'DELETE' && /^\/document-imports\/[0-9a-f-]{36}$/i.test(path));
        const isDocumentPath = documentRead || documentWrite;
        const sessionAllowed = isDocumentPath || path === '/chat' || path === '/skills/analyze' || path === '/artifacts/context'
            || path === '/artifacts' || /^\/artifacts\/[0-9a-f-]{36}(?:\/download)?$/i.test(path);
        const session = sessionAllowed ? await resolveTenantSessionRequest(c.req.raw, !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) : null;
        if (!session) return fail(c, 401, 'unauthorized', 'A valid FaroAI server credential or tenant session is required.');
        if (env.FAROAI_TENANT_MODE === 'single' && session.tenant_id !== env.FAROAI_SINGLE_TENANT_ID)
            return fail(c, 403, 'tenant_disabled', 'This deployment is restricted to its configured tenant.');
        const tenantId = session.tenant_id;
        const ephemeral = `fai_${randomBytes(32).toString('base64url')}`;
        const keyHash = createHash('sha256').update(env.API_KEY_PEPPER).update(ephemeral).digest();
        await pool.query(`INSERT INTO api_keys(tenant_id,key_hash,label,scopes)
          VALUES($1,$2,'FaroAI authenticated discovery',ARRAY['chat:write']::text[])
          ON CONFLICT (tenant_id) WHERE label='FaroAI authenticated discovery' AND revoked_at IS NULL DO NOTHING`, [tenantId, keyHash]);
        const browserKey = await pool.query(`SELECT id FROM api_keys WHERE tenant_id=$1 AND label='FaroAI authenticated discovery' AND revoked_at IS NULL`, [tenantId]);
        if (!browserKey.rows[0]) return fail(c, 503, 'tenant_configuration_unavailable', 'Tenant discovery is temporarily unavailable.');
        const csrfConsent = {
            ai_chat: c.req.header('x-faroai-ai-chat-consent') === 'true',
            ai_improve: c.req.header('x-faroai-ai-improve-consent') === 'true',
            ai_training_local: c.req.header('x-faroai-ai-training-local-consent') === 'true',
            ai_training_shared: false,
        };
        c.set('auth', { tenant: { id: tenantId, consent_version: session.consent_version ?? 0 }, scopes: isDocumentPath ? ['document:import'] : path === '/skills/analyze' ? ['gis:procurement:read'] : ['chat:write', 'gis:procurement:read', 'gis:customers:read', 'gis:sales_reports:read'], apiKeyId: browserKey.rows[0].id, actorId: `session:${session.email}`,
            consent: csrfConsent, exportRequested: c.req.header('x-faroai-export-requested') === 'true' });
        await next();
        return;
    }
    const keyHash = createHash('sha256').update(env.API_KEY_PEPPER).update(match[1]!).digest();
    const result = await pool.query(`SELECT k.id, k.tenant_id, k.scopes, k.client_credential_id, t.consent_version
       FROM api_keys k JOIN tenants t ON t.id = k.tenant_id
      WHERE k.key_hash = $1 AND k.revoked_at IS NULL AND (k.expires_at IS NULL OR k.expires_at>now()) AND t.status = 'active'`, [keyHash]);
    const row = result.rows[0];
    if (!row)
        return fail(c, 401, 'unauthorized', 'A valid FaroAI server credential is required.');
    if (env.FAROAI_TENANT_MODE === 'single' && row.tenant_id !== env.FAROAI_SINGLE_TENANT_ID) {
        return fail(c, 403, 'tenant_disabled', 'This deployment is restricted to its configured tenant.');
    }
    void pool.query('UPDATE api_keys SET last_used_at=now() WHERE id=$1', [row.id]).catch(() => undefined);
    // Consent and user intent are supplied by the authenticated calling website backend, never in JSON.
    const consent = {
        ai_chat: c.req.header('x-faroai-ai-chat-consent') === 'true',
        ai_improve: c.req.header('x-faroai-ai-improve-consent') === 'true',
        ai_training_local: c.req.header('x-faroai-ai-training-local-consent') === 'true',
        ai_training_shared: false,
    };
    const gisDocumentActor = c.req.header('x-faroai-document-actor') ?? '';
    const documentPath = c.req.path.includes('/document-imports');
    if (documentPath && row.client_credential_id && !/^[A-Za-z0-9._:-]{1,128}$/.test(gisDocumentActor))
        return fail(c, 400, 'document_actor_required', 'The GIS user context is required for this document request.');
    const actorId = row.client_credential_id && gisDocumentActor
        ? `oauth-client:${row.client_credential_id}:gis-user:${gisDocumentActor}`
        : `api-key:${row.id}`;
    c.set('auth', { tenant: { id: row.tenant_id, consent_version: row.consent_version }, scopes: row.scopes, apiKeyId: row.id,
        actorId, clientCredentialId: row.client_credential_id ?? null, consent,
        exportRequested: c.req.header('x-faroai-export-requested') === 'true' });
    await next();
};
const enforceScope = (scope: string): MiddlewareHandler<{ Variables: Variables }> => async (c, next) => {
    if (!c.get('auth').scopes.includes(scope))
        return fail(c, 403, 'forbidden', 'This credential does not have the required permission.');
    await next();
};
const enforceAnyScope = (...scopes: string[]): MiddlewareHandler<{ Variables: Variables }> => async (c, next) => {
    if (!scopes.some((scope) => c.get('auth').scopes.includes(scope)))
        return fail(c, 403, 'forbidden', 'This credential does not have the required permission.');
    await next();
};
const rateLimit: MiddlewareHandler<{ Variables: Variables }> = async (c, next) => {
    const auth = c.get('auth');
    const path = c.req.path.replace(/^\/v1/, '');
    const route = path.startsWith('/document-imports') ? 'document-imports'
        : path === '/document-types' ? 'document-types'
            : new URL(c.req.url).pathname.split('/').at(-1) ?? 'request';
    const key = `tenant:${auth.tenant.id}:rate:${route}`;
    try {
        const count = await redis.incr(key);
        if (count === 1)
            await redis.expire(key, 60);
        if (count > 60)
            return fail(c, 429, 'rate_limited', 'Too many requests. Please retry later.');
    }
    catch {
        return fail(c, 503, 'rate_limiter_unavailable', 'Requests are temporarily unavailable.');
    }
    await next();
};
async function callPython(path: string, payload: Record<string, unknown>, correlationId: string, timeoutMs = 35_000): Promise<Record<string, any>> {
    const body = JSON.stringify({ ...payload, tenant_id: payload.tenant_id, correlation_id: correlationId });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHmac('sha256', env.FAROAI_INTERNAL_SECRET).update(`${timestamp}.${body}`).digest('hex');
    let response;
    try {
        response = await fetch(new URL(path, env.PYTHON_SERVICE_URL), {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-faroai-timestamp': timestamp, 'x-faroai-signature': signature, 'x-correlation-id': correlationId },
            body,
            signal: AbortSignal.timeout(timeoutMs),
        });
    }
    catch {
        throw new Error('ai_service_unavailable');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || typeof data !== 'object' || data === null) {
        const detail = typeof data?.detail === 'string' ? data.detail : '';
        if (['paid_image_model_not_configured', 'image_request_over_model_limit', 'image_search_model_failed', 'image_embedding_failed_after_dispatch', 'image_search_embedding_invalid', 'image_search_unavailable', 'image_search_model_changed', 'image_search_index_unavailable', 'image_embedding_provider_unavailable', 'image_type_mismatch', 'invalid_image', 'image_too_large', 'jev_image_model_decision_unavailable', 'gis_module_view_required', 'gis_module_authorization_unavailable', 'mobile_candidate_invalid', 'mobile_candidate_no_longer_available', 'prompt_resolution_unavailable'].includes(detail))
            throw new Error(`ai_service:${detail}`);
        throw new Error('ai_service_failed');
    }
    return data;
}
api.use('*', authenticate, rateLimit);
api.route('/', createDocumentImportRoutes(pool, {
    enabled: env.FAROAI_DOCUMENT_IMPORT_ENABLED,
    sourceRoot: env.FAROAI_DOCUMENT_IMPORT_ROOT,
    previewRoot: env.FAROAI_DOCUMENT_PREVIEW_ROOT,
    encryptionKey: env.FAROAI_DOCUMENT_IMPORT_ENCRYPTION_KEY,
    apiKeyPepper: env.API_KEY_PEPPER,
}, async (request, tenantId, correlationId, payload) => {
    const headers = new Headers({ 'content-type': 'application/json' });
    const authorization = request.headers.get('authorization');
    const documentActor = request.headers.get('x-faroai-document-actor');
    const gisActorContext = request.headers.get('x-faroai-gis-actor-context');
    if (authorization) headers.set('authorization', authorization);
    headers.set('x-correlation-id', correlationId);
    if (documentActor) headers.set('x-faroai-document-actor', documentActor);
    if (gisActorContext) headers.set('x-faroai-gis-actor-context', gisActorContext);
    const proofPayload = `${tenantId}\n${correlationId ?? ''}\n${payload.message}\n${payload.document_context}`;
    headers.set('x-faroai-document-procurement-proof', createHmac('sha256', env.API_KEY_PEPPER).update(proofPayload).digest('hex'));
    return app.fetch(new Request(`http://faroai-internal/admin/v1/tenants/${tenantId}/procurement/assistant`, {
        method: 'POST', headers, body: JSON.stringify(payload),
    }));
}, async (request, tenantId, correlationId, draftId) => {
    const headers = new Headers({ 'content-type': 'application/json' });
    const authorization = request.headers.get('authorization');
    const documentActor = request.headers.get('x-faroai-document-actor');
    const gisActorContext = request.headers.get('x-faroai-gis-actor-context');
    if (authorization) headers.set('authorization', authorization);
    headers.set('x-correlation-id', correlationId);
    if (documentActor) headers.set('x-faroai-document-actor', documentActor);
    if (gisActorContext) headers.set('x-faroai-gis-actor-context', gisActorContext);
    return app.fetch(new Request(`http://faroai-internal/admin/v1/tenants/${tenantId}/procurement/confirm`, {
        method: 'POST', headers, body: JSON.stringify({ draft_id: draftId }),
    }));
}));
const documentSourceCleanupTimer = setInterval(() => {
    void cleanupExpiredDocumentSources(pool, {
        enabled: env.FAROAI_DOCUMENT_IMPORT_ENABLED,
        sourceRoot: env.FAROAI_DOCUMENT_IMPORT_ROOT,
        previewRoot: env.FAROAI_DOCUMENT_PREVIEW_ROOT,
        encryptionKey: env.FAROAI_DOCUMENT_IMPORT_ENCRYPTION_KEY,
        apiKeyPepper: env.API_KEY_PEPPER,
    }).catch(() => undefined);
}, 60_000);
documentSourceCleanupTimer.unref();
const artifactMimes = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' } as const;
const artifactSkills = { pdf: 'base.pdf', xlsx: 'base.xlsx', docx: 'base.docx', pptx: 'base.pptx' } as const;
function artifactActor(c: Context<{ Variables: Variables }>): string | null {
    // This is an opaque server-side session token, never a tenant ID or username.
    const actor = c.req.header('x-faroai-artifact-actor') ?? '';
    const auth = c.get('auth');
    return artifactActorHash(env.API_KEY_PEPPER, auth.tenant.id, auth.apiKeyId, actor);
}
api.post('/skills/analyze', enforceAnyScope('chat:write', 'gis:procurement:read', 'gis:procurement:write'), async (c) => {
    const auth = c.get('auth');
    const hasProcurementScope = auth.scopes.includes('gis:procurement:read')
        || auth.scopes.includes('gis:procurement:write');
    if (!auth.consent.ai_chat && !hasProcurementScope)
        return fail(c, 403, 'consent_required', 'Chat consent is required.');
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > 512_000) return fail(c, 413, 'too_large', 'The analysis input exceeds its size limit.');
    let value: unknown;
    try { value = JSON.parse(raw); } catch { return fail(c, 400, 'invalid_request', 'The analysis input is invalid.'); }
    const parsed = procurementAnalysisSchema.safeParse(value);
    if (!parsed.success) return fail(c, 400, 'invalid_request', 'The analysis input is invalid or exceeds its limits.');
    try {
      const result = await callPython('/internal/v1/skills/analyze', {
        tenant_id: auth.tenant.id, ...parsed.data,
      }, c.get('correlationId'), 15_000);
      if (result.success !== true || result.base_skill_id !== 'base.data-analysis')
        return fail(c, 503, 'analysis_unavailable', 'The data analysis skill is unavailable.');
      return c.json({ success: true, data: result, correlation_id: c.get('correlationId') });
    } catch {
      return fail(c, 503, 'analysis_unavailable', 'The data analysis skill is unavailable.');
    }
});
api.get('/artifacts/context', enforceScope('chat:write'), (c) => {
    if (!env.FAROAI_ARTIFACT_ENABLED) return fail(c, 503, 'artifacts_disabled', 'Document creation is not enabled for this deployment.');
    return c.json({ success: true, data: { tenant_id: c.get('auth').tenant.id } });
});
api.post('/artifacts', enforceScope('chat:write'), async (c) => {
    if (!env.FAROAI_ARTIFACT_ENABLED) return fail(c, 503, 'artifacts_disabled', 'Document creation is not enabled for this deployment.');
    if (!c.get('auth').exportRequested) return fail(c, 403, 'export_request_required', 'An explicit user export request is required.');
    const actor = artifactActor(c);
    if (!actor) return fail(c, 400, 'invalid_actor', 'A trusted artifact session is required.');
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > 1_048_576) return fail(c, 413, 'too_large', 'The document input is too large.');
    let value: unknown;
    try { value = JSON.parse(raw); } catch { return fail(c, 400, 'invalid_request', 'The document input is invalid.'); }
    const parsed = artifactSchema.safeParse(value);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        code: issue.code,
        field: issue.path.length ? String(issue.path[0]) : 'document',
        message: issue.message,
        type: 'type' in issue ? String(issue.type) : undefined,
      }));
      console.warn(JSON.stringify({ event: 'artifact_export_rejected', correlation_id: c.get('correlationId'), issues }));
      return fail(c, 400, 'invalid_request', artifactValidationMessage(parsed.error.issues));
    }
    console.info(JSON.stringify({ event: 'artifact_export_accepted', tenant_id: c.get('auth').tenant.id,
        format: parsed.data.format, row_count: parsed.data.rows.length, correlation_id: c.get('correlationId') }));
    const auth = c.get('auth');
    const id = randomUUID();
    const { format, ...input } = parsed.data;
    try {
        const skillId = artifactSkills[format];
        await pool.query(`INSERT INTO skill_artifact_jobs(tenant_id,id,api_key_id,actor_hash,format,base_skill_id,input_payload,expires_at)
          VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,now()+interval '24 hours')`,
        [auth.tenant.id, id, auth.apiKeyId, actor, format, skillId, JSON.stringify(input)]);
        return c.json({ success: true, data: { id, status: 'pending', format, base_skill_id: skillId, expires_in_seconds: 86400 } }, 202);
    } catch { return fail(c, 503, 'artifact_unavailable', 'The document job could not be created.'); }
});
async function getArtifact(c: Context<{ Variables: Variables }>) {
    const id = c.req.param('id');
    const actor = artifactActor(c);
    if (!actor || !z.string().uuid().safeParse(id).success) return null;
    const auth = c.get('auth');
    const result = await pool.query(`SELECT id,format,status,size_bytes,output_sha256,expires_at
      FROM skill_artifact_jobs WHERE tenant_id=$1 AND id=$2 AND api_key_id=$3 AND actor_hash=$4 AND expires_at>now()`,
    [auth.tenant.id, id, auth.apiKeyId, actor]);
    return result.rows[0] ?? null;
}
api.get('/artifacts/:id', enforceScope('chat:write'), async (c) => {
    if (!env.FAROAI_ARTIFACT_ENABLED) return fail(c, 503, 'artifacts_disabled', 'Document creation is not enabled for this deployment.');
    const item = await getArtifact(c);
    if (!item) return fail(c, 404, 'not_found', 'The document job was not found.');
    return c.json({ success: true, data: { id: item.id, status: item.status, format: item.format, expires_at: item.expires_at } });
});
api.get('/artifacts/:id/download', enforceScope('chat:write'), async (c) => {
    if (!env.FAROAI_ARTIFACT_ENABLED) return fail(c, 503, 'artifacts_disabled', 'Document creation is not enabled for this deployment.');
    const item = await getArtifact(c);
    if (!item || item.status !== 'completed' || !(item.format in artifactMimes)) return fail(c, 404, 'not_found', 'The document was not found.');
    try {
        const file = await openFile(join(env.FAROAI_ARTIFACT_ROOT, c.get('auth').tenant.id, `${item.id}.${item.format}`), fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
        try {
            const stat = await file.stat();
            if (!stat.isFile() || stat.size <= 0 || stat.size > 10 * 1024 * 1024 || stat.size !== Number(item.size_bytes)) throw new Error('invalid_artifact');
            const bytes = await file.readFile();
            if (createHash('sha256').update(bytes).digest('hex') !== item.output_sha256) throw new Error('invalid_artifact');
            return new Response(bytes, { headers: { 'Content-Type': artifactMimes[item.format as keyof typeof artifactMimes],
                'Content-Disposition': `attachment; filename="faroai-report.${item.format}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
        } finally { await file.close(); }
    } catch { return fail(c, 404, 'not_found', 'The document was not found.'); }
});
api.get('/skills/base', enforceScope('chat:write'), async (c) => {
    try {
        const catalog = await callPython('/internal/v1/skills/catalog', {
            tenant_id: c.get('auth').tenant.id,
        }, c.get('correlationId'), 5_000);
        if (!Array.isArray(catalog.skills))
            return fail(c, 503, 'base_skill_catalog_unavailable', 'The Base Skills catalog is temporarily unavailable.');
        return c.json({ success: true, data: catalog, correlation_id: c.get('correlationId') });
    } catch {
        return fail(c, 503, 'base_skill_catalog_unavailable', 'The Base Skills catalog is temporarily unavailable.');
    }
});
function mobileActorHeaders(c: Context<{ Variables: Variables }>): { actorContext: string; actorId: string } | null {
    const actorContext = c.req.header('x-faroai-gis-actor-context') ?? '';
    const actorId = c.req.header('x-faroai-document-actor') ?? '';
    const auth = c.get('auth');
    if (!auth.clientCredentialId || !/^[A-Za-z0-9._:-]{1,128}$/.test(actorId)
        || actorContext.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(actorContext)) return null;
    return { actorContext, actorId };
}
async function ensureMobileRedis(): Promise<void> {
    if (redis.status === 'wait') await redis.connect();
    if (redis.status !== 'ready') throw new Error('mobile_redis_unavailable');
}
const mobileCandidateReadLua = `
local raw = redis.call('GET', KEYS[1])
if not raw then return nil end
local item = cjson.decode(raw)
if item.tenant_id ~= ARGV[1] or item.actor_id ~= ARGV[2] or item.credential_id ~= ARGV[3] then
  return '__not_owner__'
end
return raw
`;
api.post('/mobile/prompt-candidates', enforceScope('chat:write'), async (c) => {
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > 8_000)
        return fail(c, 413, 'too_large', 'The request is too large.');
    let input;
    try { input = JSON.parse(raw); }
    catch { return fail(c, 400, 'invalid_request', 'The request must contain valid JSON.'); }
    const parsed = mobilePromptCandidatesSchema.safeParse(input);
    if (!parsed.success)
        return fail(c, 400, 'invalid_request', 'The mobile prompt request is invalid.');
    const auth = c.get('auth');
    if (!auth.consent.ai_chat || parsed.data.ai_chat_consent !== true)
        return fail(c, 403, 'consent_required', 'Chat consent is required.');
    const actor = mobileActorHeaders(c);
    if (!actor)
        return fail(c, 403, 'gis_actor_required', 'A signed-in GIS user context is required.');
    const requestId = parsed.data.request_id?.toLowerCase() ?? randomUUID();
    try {
        const allConnections = await mcpConnectionsForTenant(auth.tenant.id);
        const mcpConnections = allConnections.map((connection) => connection.integration_key === 'gis'
            ? { ...connection, actor_context: actor.actorContext }
            : connection);
        const resolved = await callPython('/internal/v1/mobile/prompt-candidates', {
            tenant_id: auth.tenant.id,
            scopes: auth.scopes,
            mcp_connections: mcpConnections,
            text: parsed.data.text,
            request_id: requestId,
            transcript_alternatives: parsed.data.transcript_alternatives,
            locale: parsed.data.locale,
        }, c.get('correlationId'), 8_000);
        if (!Array.isArray(resolved.candidates) || !['matched', 'ambiguous', 'no_confident_match'].includes(String(resolved.resolution_status)))
            return fail(c, 503, 'prompt_resolution_unavailable', 'Prompt suggestions are temporarily unavailable.');
        if (resolved.request_id !== requestId)
            return fail(c, 503, 'prompt_resolution_unavailable', 'Prompt suggestions are temporarily unavailable.');
        const safeCandidates: Array<{ candidate_id: string; prompt: string; accuracy: number; related_module: string }> = [];
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
        for (const candidate of resolved.candidates.slice(0, 10)) {
            if (!candidate || typeof candidate !== 'object' || typeof candidate.prompt !== 'string'
                || typeof candidate.related_module !== 'string' || typeof candidate.accuracy !== 'number'
                || !Number.isFinite(candidate.accuracy) || candidate.accuracy < 0 || candidate.accuracy > 1
                || !candidate.route || typeof candidate.route !== 'object') continue;
            const candidateId = randomBytes(24).toString('base64url');
            const record = {
                tenant_id: auth.tenant.id,
                actor_id: auth.actorId,
                credential_id: auth.clientCredentialId,
                prompt: candidate.prompt.slice(0, 500),
                accuracy: candidate.accuracy,
                related_module: candidate.related_module,
                mobile_route: {
                    related_module: candidate.related_module,
                    gis_view_module: typeof candidate.gis_view_module === 'string' ? candidate.gis_view_module : '',
                    accuracy: candidate.accuracy,
                    route: candidate.route,
                },
            };
            await ensureMobileRedis();
            const key = `mobile-prompt:candidate:${createHash('sha256').update(candidateId).digest('hex')}`;
            const stored = await redis.set(key, JSON.stringify(record), 'EX', 600, 'NX');
            if (stored !== 'OK') continue;
            safeCandidates.push({ candidate_id: candidateId, prompt: record.prompt,
                accuracy: record.accuracy, related_module: record.related_module });
        }
        return c.json({
            request_id: requestId,
            resolution_status: safeCandidates.length === 0 ? 'no_confident_match' : resolved.resolution_status,
            candidates: safeCandidates,
            expires_at: expiresAt,
        }, 200, { 'Cache-Control': 'no-store' });
    } catch (error) {
        if (error instanceof Error && error.message === 'ai_service:prompt_resolution_unavailable')
            return fail(c, 503, 'prompt_resolution_unavailable', 'Prompt suggestions are temporarily unavailable.');
        return fail(c, 503, 'prompt_resolution_unavailable', 'Prompt suggestions are temporarily unavailable.');
    }
});
api.post('/mobile/prompt-execute', enforceScope('chat:write'), async (c) => {
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > 2_000)
        return fail(c, 413, 'too_large', 'The request is too large.');
    let input;
    try { input = JSON.parse(raw); }
    catch { return fail(c, 400, 'invalid_request', 'The request must contain valid JSON.'); }
    const parsed = mobilePromptExecuteSchema.safeParse(input);
    if (!parsed.success)
        return fail(c, 400, 'invalid_request', 'The mobile prompt selection is invalid.');
    const auth = c.get('auth');
    if (!auth.consent.ai_chat)
        return fail(c, 403, 'consent_required', 'Chat consent is required.');
    const actor = mobileActorHeaders(c);
    if (!actor)
        return fail(c, 403, 'gis_actor_required', 'A signed-in GIS user context is required.');
    let stored: string | null;
    try {
        await ensureMobileRedis();
        const key = `mobile-prompt:candidate:${createHash('sha256').update(parsed.data.candidate_id).digest('hex')}`;
        const storedCandidate = await redis.eval(mobileCandidateReadLua, 1, key, auth.tenant.id, auth.actorId, auth.clientCredentialId ?? '');
        if (storedCandidate === '__not_owner__')
            return fail(c, 404, 'candidate_not_found', 'The selected prompt is no longer available.');
        stored = typeof storedCandidate === 'string' ? storedCandidate : null;
    } catch {
        return fail(c, 503, 'candidate_store_unavailable', 'The selected prompt is temporarily unavailable.');
    }
    if (!stored)
        return fail(c, 404, 'candidate_not_found', 'The selected prompt has expired. Request new suggestions.');
    let candidate: any;
    try { candidate = JSON.parse(stored); }
    catch { return fail(c, 404, 'candidate_not_found', 'The selected prompt is no longer available.'); }
    if (candidate.tenant_id !== auth.tenant.id || candidate.actor_id !== auth.actorId
        || candidate.credential_id !== auth.clientCredentialId || typeof candidate.prompt !== 'string'
        || typeof candidate.related_module !== 'string' || !candidate.mobile_route || typeof candidate.mobile_route !== 'object')
        return fail(c, 404, 'candidate_not_found', 'The selected prompt is no longer available.');

    let providerCandidates: Awaited<ReturnType<typeof modelCandidatesForTenant>> = [];
    let mcpConnections: Awaited<ReturnType<typeof mcpConnectionsForTenant>> = [];
    let reservationId: string | null = null;
    try {
        const needsKnowledgeAnswerModel = candidate.related_module === 'knowledge';
        const [loadedProviders, loadedConnections] = await Promise.all([
            needsKnowledgeAnswerModel ? modelCandidatesForTenant(auth.tenant.id) : Promise.resolve([]),
            mcpConnectionsForTenant(auth.tenant.id),
        ]);
        providerCandidates = loadedProviders;
        mcpConnections = loadedConnections;
        if (needsKnowledgeAnswerModel && providerCandidates.length > 0) {
            reservationId = await reserveModelCredit(auth.tenant.id, c.get('correlationId'));
            if (!reservationId) providerCandidates = [];
        }
    } catch {
        return fail(c, 503, 'tenant_configuration_unavailable', 'The tenant configuration is temporarily unavailable.');
    }
    mcpConnections = mcpConnections.map((connection) => connection.integration_key === 'gis'
        ? { ...connection, actor_context: actor.actorContext }
        : connection);
    try {
        const result = await callPython('/internal/v1/mobile/prompt-execute', {
            tenant_id: auth.tenant.id,
            consent: { ...auth.consent, ai_chat: true, ai_improve: false, ai_training_local: false, ai_training_shared: false },
            scopes: auth.scopes,
            decision_api_key: '',
            provider_candidates: providerCandidates,
            mcp_connections: mcpConnections,
            prompt: candidate.prompt,
            mobile_route: candidate.mobile_route,
            page: parsed.data.page,
            page_size: parsed.data.page_size,
            image_text_search_credit_reserved: Boolean(reservationId),
        }, c.get('correlationId'), 65_000);
        const resultSchema = z.object({
            prompt: z.string().max(500), accuracy: z.number().min(0).max(1), has_result: z.boolean(),
            result: z.array(z.object({
                id: z.string().max(100).nullable(), title: z.string().min(1).max(160), subtitle: z.string().max(240).nullable(),
                status: z.string().max(60).nullable(), image_url: z.string().max(1000).nullable(),
                fields: z.array(z.object({ key: z.string().max(80), label: z.string().max(80), value: z.string().max(2000) }).strict()).max(16),
            }).strict()).max(100),
            related_module: z.string().max(60),
            lookup_status: z.enum(['found', 'no_data', 'denied', 'unsupported', 'unavailable']),
            result_count: z.number().int().nonnegative().nullable(),
            pagination: z.object({ page: z.number().int().min(1), page_size: z.number().int().min(1).max(100), has_more: z.boolean() }).strict(),
            error_code: z.string().max(60).optional(),
            credit_consumed: z.boolean().optional(),
        }).strict();
        const validated = resultSchema.safeParse(result);
        if (!validated.success) {
            if (reservationId) await settleModelCredit(reservationId, false).catch(() => undefined);
            return fail(c, 502, 'invalid_mobile_result', 'FaroAI returned an invalid lookup result.');
        }
        if (reservationId) await settleModelCredit(reservationId,
            validated.data.credit_consumed ?? (result.ai === true || result.decision_used === true));
        const { credit_consumed: _creditConsumed, ...publicResult } = validated.data;
        return c.json(publicResult, 200, { 'Cache-Control': 'no-store' });
    } catch (error) {
        if (reservationId) await settleModelCredit(reservationId, false).catch(() => undefined);
        if (error instanceof Error && error.message === 'ai_service:gis_module_view_required')
            return fail(c, 403, 'gis_module_view_required', 'Your GIS role does not have View permission for this module.');
        if (error instanceof Error && error.message === 'ai_service:gis_module_authorization_unavailable')
            return fail(c, 503, 'gis_module_authorization_unavailable', 'GIS could not verify your module permission. Please retry or contact the GIS administrator.');
        if (error instanceof Error && error.message === 'ai_service:mobile_candidate_no_longer_available')
            return fail(c, 409, 'candidate_no_longer_available', 'The selected search is no longer enabled. Request suggestions again.');
        if (error instanceof Error && error.message === 'ai_service:mobile_candidate_invalid')
            return fail(c, 400, 'candidate_invalid', 'The selected prompt could not be validated.');
        return fail(c, 502, 'mobile_lookup_unavailable', 'FaroAI could not complete this lookup. Please try again.');
    }
});
api.post('/chat', enforceScope('chat:write'), async (c) => {
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > 2_100_000)
        return fail(c, 413, 'too_large', 'The request is too large.');
    let input;
    try {
        input = JSON.parse(raw);
    }
    catch {
        return fail(c, 400, 'invalid_request', 'The request must contain valid JSON.');
    }
    const parsed = chatSchema.safeParse(input);
    if (!parsed.success)
        return fail(c, 400, 'invalid_request', 'The chat request is invalid.');
    const auth = c.get('auth');
    if (!auth.consent.ai_chat)
        return fail(c, 403, 'consent_required', 'Chat consent is required.');
    let modelCandidates: Awaited<ReturnType<typeof modelCandidatesForTenant>> = [];
    let mcpConnections: Awaited<ReturnType<typeof mcpConnectionsForTenant>> = [];
    let decisionApiKey = '';
    let reservationId = null;
    try {
        modelCandidates = await modelCandidatesForTenant(auth.tenant.id);
        mcpConnections = await mcpConnectionsForTenant(auth.tenant.id);
        decisionApiKey = await jevDecisionApiKey();
        if (modelCandidates.length > 0 || decisionApiKey || parsed.data.image_base64) {
            reservationId = await reserveModelCredit(auth.tenant.id, c.get('correlationId'));
            if (!reservationId) {
                modelCandidates = [];
                decisionApiKey = '';
            }
        }
    }
    catch {
        return fail(c, 503, 'tenant_configuration_unavailable', 'The model or MCP configuration is temporarily unavailable.');
    }
    try {
        const promptResolution = await resolvePromptMapping(auth.tenant.id, parsed.data.message);
        const isBareSalesOverview = /^(?:sales?|sales\s+reports?|ยอดขาย|รายงานยอดขาย)(?:\s+(?:this month|current month|last month|previous month|today|this week|last week|previous week|this year|current year|last year|previous year|year to date|ytd|q[1-4](?:\s+20\d{2})?|20\d{2}-\d{2}-\d{2}|january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|october|oct|november|nov|december|dec|เดือนนี้|เดือนปัจจุบัน|เดือนก่อน|เดือนที่แล้ว|วันนี้|สัปดาห์นี้|อาทิตย์นี้|สัปดาห์ก่อน|อาทิตย์ก่อน|ปีนี้|ปีก่อน|ปีที่แล้ว))*[?.!,;]*$/i.test(promptResolution.message.trim());
        const result = await callPython('/internal/v1/chat', {
            tenant_id: auth.tenant.id,
            consent: auth.consent,
            scopes: auth.scopes,
            decision_api_key: decisionApiKey,
            provider_candidates: modelCandidates,
            // Opaque GIS-signed assertion; FaroAI relays it without interpreting it.
            mcp_connections: mcpConnections.map((connection) => connection.integration_key === 'gis'
                ? { ...connection, actor_context: c.req.header('x-faroai-gis-actor-context') ?? '' }
                : connection),
            message: promptResolution.message,
            prompt_mapping: promptResolution.mapping,
            image_base64: parsed.data.image_base64,
            image_media_type: parsed.data.image_media_type,
            image_query_credit_reserved: Boolean(parsed.data.image_base64 && reservationId),
            image_text_search_credit_reserved: Boolean(reservationId),
            history: parsed.data.history,
            state: parsed.data.state,
        }, c.get('correlationId'), parsed.data.image_base64 || isBareSalesOverview ? 65_000 : 35_000);
        if (reservationId)
            await settleModelCredit(reservationId, result.ai === true || result.decision_used === true);
        return c.json({ ...result, success: true, correlation_id: c.get('correlationId') });
    }
    catch (error) {
        if (reservationId)
            await settleModelCredit(reservationId, error instanceof Error
                && ['ai_service:image_embedding_failed_after_dispatch', 'ai_service:image_search_embedding_invalid'].includes(error.message)).catch(() => undefined);
        if (error instanceof Error && error.message === 'ai_service:gis_module_view_required')
            return fail(c, 403, 'gis_module_view_required', 'Your GIS role does not have View permission for this module.');
        if (error instanceof Error && error.message === 'ai_service:gis_module_authorization_unavailable')
            return fail(c, 503, 'gis_module_authorization_unavailable', 'GIS could not verify your module permission. Please retry or contact the GIS administrator.');
        if (error instanceof Error && error.message === 'ai_service:paid_image_model_not_configured')
            return fail(c, 409, 'image_model_unavailable', 'Configure a paid image-capable model with a verified per-image price and allow at least one image per request.');
        if (error instanceof Error && error.message === 'ai_service:image_request_over_model_limit')
            return fail(c, 409, 'image_request_over_limit', 'This image search exceeds the model token or request cost limit.');
        if (error instanceof Error && error.message === 'ai_service:image_search_model_failed')
            return fail(c, 502, 'image_search_failed', 'The configured model could not analyze this image. Try another image or model.');
        if (error instanceof Error && error.message === 'ai_service:jev_image_model_decision_unavailable')
            return fail(c, 503, 'image_model_decision_unavailable', 'Jev could not select an eligible image model right now. Please try again.');
        if (error instanceof Error && ['ai_service:image_embedding_failed_after_dispatch', 'ai_service:image_search_embedding_invalid'].includes(error.message))
            return fail(c, 502, 'image_search_failed', 'The reference image was sent to OpenRouter but could not be used to search indexed products. The request credit was consumed.');
        if (error instanceof Error && ['ai_service:image_type_mismatch', 'ai_service:invalid_image', 'ai_service:image_too_large'].includes(error.message))
            return fail(c, 400, 'invalid_image', 'Use a valid JPEG, PNG, or WebP image smaller than 1.5 MB.');
        return fail(c, 502, 'ai_service_failed', 'The assistant is temporarily unavailable.');
    }
});
api.post('/feedback', enforceScope('feedback:write'), async (c) => {
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > env.MAX_BODY_BYTES)
        return fail(c, 413, 'too_large', 'The request is too large.');
    let input;
    try {
        input = JSON.parse(raw);
    }
    catch {
        return fail(c, 400, 'invalid_request', 'The request must contain valid JSON.');
    }
    const parsed = feedbackSchema.safeParse(input);
    if (!parsed.success)
        return fail(c, 400, 'invalid_request', 'The feedback request is invalid.');
    try {
        const result = await callPython('/internal/v1/feedback', {
            tenant_id: c.get('auth').tenant.id,
            consent: c.get('auth').consent,
            ...parsed.data,
        }, c.get('correlationId'));
        return c.json({ ...result, success: true, correlation_id: c.get('correlationId') });
    }
    catch {
        return fail(c, 502, 'ai_service_failed', 'Feedback could not be recorded.');
    }
});
api.post('/knowledge/index', enforceScope('knowledge:write'), async (c) => {
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > env.MAX_BODY_BYTES * 10)
        return fail(c, 413, 'too_large', 'The indexing request is too large.');
    let input;
    try {
        input = JSON.parse(raw);
    }
    catch {
        return fail(c, 400, 'invalid_request', 'The request must contain valid JSON.');
    }
    const parsed = indexSchema.safeParse(input);
    if (!parsed.success)
        return fail(c, 400, 'invalid_request', 'The indexing request is invalid.');
    try {
        const result = await callPython('/internal/v1/knowledge/index', {
            tenant_id: c.get('auth').tenant.id,
            ...parsed.data,
        }, c.get('correlationId'));
        return c.json({ ...result, success: true, correlation_id: c.get('correlationId') }, 202);
    }
    catch {
        return fail(c, 502, 'ai_service_failed', 'The indexing request could not be accepted.');
    }
});
api.post('/mcp/sources', enforceScope('mcp:write'), async (c) => {
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > env.MAX_BODY_BYTES)
        return fail(c, 413, 'too_large', 'The request is too large.');
    let input;
    try {
        input = JSON.parse(raw);
    }
    catch {
        return fail(c, 400, 'invalid_request', 'The request must contain valid JSON.');
    }
    const parsed = sourceSchema.safeParse(input);
    if (!parsed.success)
        return fail(c, 400, 'invalid_request', 'The source configuration is invalid.');
    const auth = c.get('auth');
    if (parsed.data.endpoint_secret_ref && !parsed.data.endpoint_secret_ref.startsWith(`tenant/${auth.tenant.id}/mcp/`)) {
        return fail(c, 400, 'invalid_request', 'The source secret reference must belong to this tenant.');
    }
    if (parsed.data.mode === 'live' && parsed.data.allowed_tools.length === 0) {
        return fail(c, 400, 'invalid_request', 'Live sources must define an allow-list of tools.');
    }
    if (parsed.data.mode === 'indexed' && parsed.data.allowed_resources.length === 0) {
        return fail(c, 400, 'invalid_request', 'Indexed sources must define an allow-list of resources.');
    }
    const result = await pool.query(`INSERT INTO mcp_sources(tenant_id,name,mode,endpoint_secret_ref,allowed_resources,allowed_tools,refresh_seconds,status)
     VALUES($1,$2,$3,$4,$5,$6,$7,'active') RETURNING id`, [auth.tenant.id, parsed.data.name, parsed.data.mode, parsed.data.endpoint_secret_ref,
        parsed.data.allowed_resources, parsed.data.allowed_tools, parsed.data.refresh_seconds]);
    const sourceId = result.rows[0]?.id;
    if (!sourceId)
        return fail(c, 500, 'server_error', 'The source could not be saved.');
    await pool.query(`INSERT INTO audit_events(tenant_id,correlation_id,actor_key_id,action,resource_type,resource_id)
     VALUES($1,$2,$3,'mcp.source.created','mcp_source',$4)`, [auth.tenant.id, c.get('correlationId'), auth.apiKeyId, sourceId]);
    return c.json({ success: true, source: { id: sourceId, name: parsed.data.name, mode: parsed.data.mode, status: 'active' }, correlation_id: c.get('correlationId') }, 201);
});
api.get('/mcp/sources', enforceScope('mcp:write'), async (c) => {
    const result = await pool.query(`SELECT id,name,mode,allowed_resources,allowed_tools,refresh_seconds,source_version,status,last_synced_at
       FROM mcp_sources WHERE tenant_id=$1 ORDER BY created_at DESC`, [c.get('auth').tenant.id]);
    return c.json({ success: true, sources: result.rows, correlation_id: c.get('correlationId') });
});
api.post('/catalogue/sync', enforceScope('catalogue:write'), async (c) => {
    const raw = await c.req.text();
    if (Buffer.byteLength(raw, 'utf8') > env.MAX_BODY_BYTES * 10)
        return fail(c, 413, 'too_large', 'The catalogue batch is too large.');
    let input;
    try {
        input = JSON.parse(raw);
    }
    catch {
        return fail(c, 400, 'invalid_request', 'The request must contain valid JSON.');
    }
    const parsed = catalogueSchema.safeParse(input);
    if (!parsed.success)
        return fail(c, 400, 'invalid_request', 'The catalogue batch is invalid.');
    const auth = c.get('auth');
    const embeddingJobId = randomUUID();
    const embeddingModel = process.env.EMBEDDING_MODEL ?? 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2';
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        for (const product of parsed.data.products) {
            await client.query(`INSERT INTO products(tenant_id,id,sku,name,path,image,product_type,metal,metal_karat,metal_color,stone_type,stone_shape,stone_carat,price,currency,weight,availability,search_text,summary,catalogue_version,updated_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,now())
         ON CONFLICT (tenant_id,id) DO UPDATE SET sku=EXCLUDED.sku,name=EXCLUDED.name,path=EXCLUDED.path,image=EXCLUDED.image,
           product_type=EXCLUDED.product_type,metal=EXCLUDED.metal,metal_karat=EXCLUDED.metal_karat,metal_color=EXCLUDED.metal_color,
           stone_type=EXCLUDED.stone_type,stone_shape=EXCLUDED.stone_shape,stone_carat=EXCLUDED.stone_carat,price=EXCLUDED.price,
           currency=EXCLUDED.currency,weight=EXCLUDED.weight,availability=EXCLUDED.availability,search_text=EXCLUDED.search_text,
           summary=EXCLUDED.summary,catalogue_version=EXCLUDED.catalogue_version,updated_at=now()`, [auth.tenant.id, product.id, product.sku, product.name, product.path, product.image, product.product_type,
                product.metal, product.metal_karat, product.metal_color, product.stone_type, product.stone_shape,
                product.stone_carat, product.price, product.currency, product.weight, product.availability,
                product.search_text, product.summary, parsed.data.catalogue_version]);
        }
        await client.query(`INSERT INTO embedding_jobs(tenant_id,id,source_id,source_version,collection_name,embedding_model,job_kind,status,total_documents,payload,correlation_id)
         VALUES($1,$2,NULL,$3,'faroai_products_v1',$4,'catalogue_products','pending',$5,$6,$7)`, [
            auth.tenant.id, embeddingJobId, parsed.data.catalogue_version, embeddingModel,
            parsed.data.products.length + parsed.data.deleted_product_ids.length,
            JSON.stringify({ product_ids: parsed.data.products.map((product) => product.id), deleted_product_ids: parsed.data.deleted_product_ids }),
            c.get('correlationId'),
        ]);
        await client.query(`INSERT INTO audit_events(tenant_id,correlation_id,actor_key_id,action,resource_type,resource_id,metadata)
       VALUES($1,$2,$3,'catalogue.synced','catalogue',$4,$5)`, [auth.tenant.id, c.get('correlationId'), auth.apiKeyId, parsed.data.catalogue_version,
            JSON.stringify({ product_count: parsed.data.products.length, deleted_product_count: parsed.data.deleted_product_ids.length, embedding_job_id: embeddingJobId })]);
        await client.query('COMMIT');
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
    try {
        await redis.xadd('platform:queue:embedding', 'MAXLEN', '~', 100_000, '*', 'job_id', embeddingJobId, 'tenant_id', auth.tenant.id);
        await pool.query("UPDATE embedding_jobs SET status='queued',updated_at=now() WHERE tenant_id=$1 AND id=$2 AND status='pending'", [auth.tenant.id, embeddingJobId]);
    }
    catch { /* The durable pending job is picked up by worker reconciliation. */ }
    return c.json({ success: true, accepted: parsed.data.products.length, deleted: parsed.data.deleted_product_ids.length,
      embedding_job_id: embeddingJobId, embedding_status: 'pending', catalogue_version: parsed.data.catalogue_version, correlation_id: c.get('correlationId') }, 202);
});
api.get('/embedding/jobs/:jobId', enforceScope('knowledge:write'), async (c) => {
    const jobId = c.req.param('jobId');
    if (!/^[0-9a-f-]{36}$/i.test(jobId))
        return fail(c, 400, 'invalid_request', 'The job identifier is invalid.');
    const result = await pool.query(`SELECT id,status,total_documents,completed_documents,source_version,collection_name,embedding_model,job_kind,error_code,created_at,updated_at
       FROM embedding_jobs WHERE tenant_id=$1 AND id=$2`, [c.get('auth').tenant.id, jobId]);
    if (!result.rows[0])
        return fail(c, 404, 'not_found', 'The job was not found.');
    return c.json({ success: true, job: result.rows[0], correlation_id: c.get('correlationId') });
});
app.route('/admin/v1', adminRoutes);
app.route('/tenant/v1', tenantMcpRoutes);
app.route('/v1', api);
app.notFound((c) => fail(c, 404, 'not_found', 'The requested endpoint was not found.'));
app.onError((error, c) => {
    console.error(JSON.stringify({ event: 'request_failed', correlation_id: c.get('correlationId'), name: error.name }));
    return fail(c, 500, 'server_error', 'The request could not be completed.');
});
serve({ fetch: app.fetch, port: env.PORT, hostname: '0.0.0.0' });
process.on('SIGTERM', async () => {
    await Promise.allSettled([pool.end(), redis.quit()]);
    process.exit(0);
});
