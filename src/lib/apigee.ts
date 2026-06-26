import { GoogleAuth } from 'google-auth-library'
import { LRUCache } from 'lru-cache'
import { getEnv } from './env'
import { extractUpstreamStatus } from './upstreamError'

// Apigee Management API client — Phase 2 BFF.
//
// Wave 7.1.1 melhorias do review:
// - **A.1**: cache separado por entidade (products / developers) — mutação
//   de app não invalida products desnecessariamente.
// - **A.3**: retry exponencial para 429/503 em mutações (Retry-After-aware).
// - **C.1**: getDeveloper cacheado (TTL 5min) — DRR-010 não chama Apigee toda vez.

const APIGEE_SCOPES = ['https://www.googleapis.com/auth/cloud-platform']
const PRODUCTS_TTL_MS = 60_000
const DEVELOPERS_TTL_MS = 5 * 60_000

let cachedAuth: GoogleAuth | undefined

function getAuth(): GoogleAuth {
  if (!cachedAuth) {
    cachedAuth = new GoogleAuth({ scopes: APIGEE_SCOPES })
  }
  return cachedAuth
}

export function __resetApigeeAuthForTests(): void {
  cachedAuth = undefined
}

// --- Caches separados por entidade (review A.1) ---

type CachedValue = { data: unknown }

const apiProductsCache = new LRUCache<string, CachedValue>({
  max: 64,
  ttl: PRODUCTS_TTL_MS,
  allowStale: false,
})

const developersCache = new LRUCache<string, CachedValue>({
  max: 256,
  ttl: DEVELOPERS_TTL_MS,
  allowStale: false,
})

// Apps NÃO cacheamos — per-user, alta cardinality, dados mutáveis pelo próprio
// user. Deixa o Apigee responder.

// SVC-V2-06 fix (review 2026-06-16): cache stampede prevention para Apigee.
// N requests concorrentes para mesma chave (cache miss) → N fetches Apigee →
// quota burn + 429 storm. Map de Promises pendentes deduplica in-flight.
const pendingApigeeFetches = new Map<string, Promise<unknown>>()

export function __clearApigeeCacheForTests(): void {
  apiProductsCache.clear()
  developersCache.clear()
  pendingApigeeFetches.clear()
}

async function cachedGet<T>(
  cache: LRUCache<string, CachedValue>,
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
): Promise<T> {
  const existing = cache.get(key)
  if (existing !== undefined) return existing.data as T

  // Dedup fetches in-flight.
  const inflight = pendingApigeeFetches.get(key)
  if (inflight) return inflight as Promise<T>

  const promise = (async (): Promise<T> => {
    try {
      const value = await fetcher()
      cache.set(key, { data: value }, { ttl: ttlMs })
      return value
    } finally {
      pendingApigeeFetches.delete(key)
    }
  })()

  pendingApigeeFetches.set(key, promise)
  return promise
}

function requireApigeeConfig(): { org: string; base: string } {
  const env = getEnv()
  if (!env.APIGEE_ORG) {
    throw new Error(
      'APIGEE_ORG is required to call Apigee Management API.',
    )
  }
  return { org: env.APIGEE_ORG, base: env.APIGEE_API_BASE }
}

async function apigeeGet<T>(url: string, timeoutMs = 10_000): Promise<T> {
  const client = await getAuth().getClient()
  const res = await client.request<T>({ url, method: 'GET', timeout: timeoutMs })
  return res.data
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

function retryDelayMs(attempt: number, err: unknown): number {
  // Honra Retry-After header se presente.
  const headers = (err as { response?: { headers?: Record<string, unknown> } }).response?.headers
  if (headers && typeof headers === 'object') {
    const retryAfter = (headers as Record<string, unknown>)['retry-after']
    if (typeof retryAfter === 'string') {
      const secs = Number(retryAfter)
      if (Number.isFinite(secs) && secs > 0) return Math.min(secs * 1000, 10_000)
    }
  }
  return Math.min(100 * Math.pow(2, attempt), 5_000)
}

/**
 * Mutação para Apigee (POST/PUT/DELETE). Retry exponencial para 429/503;
 * outros erros propagam. Invalida cache apropriado pela URL.
 */
async function apigeeMutate<T>(
  url: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body?: unknown,
  timeoutMs = 10_000,
): Promise<T> {
  const client = await getAuth().getClient()
  let lastErr: unknown

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await client.request<T>({
        url,
        method,
        timeout: timeoutMs,
        ...(body !== undefined
          ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }
          : {}),
      })
      invalidateCacheForMutation(url)
      return res.data
    } catch (err) {
      lastErr = err
      const status = extractUpstreamStatus(err)
      // Retry só em rate limit / service unavailable.
      if ((status === 429 || status === 503) && attempt < 2) {
        await sleep(retryDelayMs(attempt, err))
        continue
      }
      throw err
    }
  }
  throw lastErr
}

/**
 * Invalida APENAS o cache relevante baseado na URL — em vez de limpar tudo.
 * Mutação de app de developer NÃO afeta cache de products.
 */
function invalidateCacheForMutation(url: string): void {
  if (url.includes('/apiproducts')) {
    apiProductsCache.clear()
    return
  }
  if (url.includes('/developers/')) {
    // Mutação em developer ou app — limpa só developer cache (apps não cacheamos).
    // Mais granular: limpar apenas a key do developer afetado.
    const match = url.match(/\/developers\/([^/]+)/)
    if (match?.[1]) {
      developersCache.delete(`developer:${decodeURIComponent(match[1])}`)
    } else {
      developersCache.clear()
    }
  }
}

// --- API Products ---

export type ApigeeApiProduct = {
  name: string
  displayName?: string
  description?: string
  environments?: string[]
  scopes?: string[]
  approvalType?: 'auto' | 'manual'
  attributes?: { name: string; value: string }[]
  proxies?: string[]
  quota?: string
  quotaInterval?: string
  quotaTimeUnit?: string
  createdAt?: string
  lastModifiedAt?: string
}

export type ListApiProductsResponse = {
  apiProduct?: ApigeeApiProduct[]
}

export type ListApiProductsOptions = {
  expand?: boolean
  count?: number
}

export async function listApiProducts(
  options: ListApiProductsOptions = {},
): Promise<ListApiProductsResponse> {
  const { org, base } = requireApigeeConfig()
  const url = new URL(`${base}/organizations/${org}/apiproducts`)
  if (options.expand) url.searchParams.set('expand', 'true')
  if (options.count !== undefined) url.searchParams.set('count', String(options.count))
  const finalUrl = url.toString()

  return cachedGet(apiProductsCache, `apiproducts:${finalUrl}`, PRODUCTS_TTL_MS, () =>
    apigeeGet<ListApiProductsResponse>(finalUrl),
  )
}

// --- Developer Apps ---

export type ApigeeAppCredential = {
  consumerKey?: string
  consumerSecret?: string
  status?: string
  expiresAt?: string
  issuedAt?: string
  apiProducts?: { apiproduct?: string; status?: string }[]
}

export type ApigeeApp = {
  appId?: string
  name?: string
  displayName?: string
  status?: string
  callbackUrl?: string
  createdAt?: string
  lastModifiedAt?: string
  credentials?: ApigeeAppCredential[]
  attributes?: { name: string; value: string }[]
}

export type ListDeveloperAppsResponse = {
  app?: ApigeeApp[]
}

export async function listDeveloperApps(
  developerEmail: string,
  options: { expand?: boolean } = {},
): Promise<ListDeveloperAppsResponse> {
  const { org, base } = requireApigeeConfig()
  const encodedEmail = encodeURIComponent(developerEmail)
  const url = new URL(`${base}/organizations/${org}/developers/${encodedEmail}/apps`)
  if (options.expand) url.searchParams.set('expand', 'true')
  return apigeeGet<ListDeveloperAppsResponse>(url.toString())
}

export async function getDeveloperApp(
  developerEmail: string,
  appNameOrId: string,
): Promise<ApigeeApp> {
  const { org, base } = requireApigeeConfig()
  const encodedEmail = encodeURIComponent(developerEmail)
  const encodedApp = encodeURIComponent(appNameOrId)
  const url = `${base}/organizations/${org}/developers/${encodedEmail}/apps/${encodedApp}`
  return apigeeGet<ApigeeApp>(url)
}

// --- Developer (parent entity) ---

export type ApigeeDeveloper = {
  email?: string
  developerId?: string
  firstName?: string
  lastName?: string
  userName?: string
  status?: string
  createdAt?: string
  lastModifiedAt?: string
  apps?: string[]
}

/**
 * Carrega developer parent. Cacheado por 5min (DRR-010 melhoria).
 * Mutações em /developers/{email}/* invalidam essa key específica.
 */
export async function getDeveloper(email: string): Promise<ApigeeDeveloper> {
  const { org, base } = requireApigeeConfig()
  const url = `${base}/organizations/${org}/developers/${encodeURIComponent(email)}`
  return cachedGet(developersCache, `developer:${email}`, DEVELOPERS_TTL_MS, () =>
    apigeeGet<ApigeeDeveloper>(url),
  )
}

// --- Developer mutations ---

export type CreateDeveloperBody = {
  email: string
  userName: string
  firstName: string
  lastName: string
}

/**
 * Provisiona um developer na organização Apigee (POST .../developers). Usado no
 * fluxo de cadastro para criar o developer correspondente à conta nova. A
 * escrita real é gated (runtime/owner); em teste o cliente Apigee é mockado.
 */
export async function createDeveloper(body: CreateDeveloperBody): Promise<ApigeeDeveloper> {
  const { org, base } = requireApigeeConfig()
  return apigeeMutate<ApigeeDeveloper>(`${base}/organizations/${org}/developers`, 'POST', body)
}

// --- App mutations ---

export type CreateDeveloperAppBody = {
  name: string
  apiProducts: string[]
  callbackUrl?: string
  attributes?: { name: string; value: string }[]
  scopes?: string[]
}

export async function createDeveloperApp(
  developerEmail: string,
  body: CreateDeveloperAppBody,
): Promise<ApigeeApp> {
  const { org, base } = requireApigeeConfig()
  const encoded = encodeURIComponent(developerEmail)
  return apigeeMutate<ApigeeApp>(
    `${base}/organizations/${org}/developers/${encoded}/apps`,
    'POST',
    body,
  )
}

export type UpdateDeveloperAppBody = {
  name?: string
  callbackUrl?: string
  status?: string
  attributes?: { name: string; value: string }[]
  apiProducts?: string[]
  scopes?: string[]
}

export async function updateDeveloperApp(
  developerEmail: string,
  appNameOrId: string,
  body: UpdateDeveloperAppBody,
): Promise<ApigeeApp> {
  const { org, base } = requireApigeeConfig()
  const encodedEmail = encodeURIComponent(developerEmail)
  const encodedApp = encodeURIComponent(appNameOrId)
  return apigeeMutate<ApigeeApp>(
    `${base}/organizations/${org}/developers/${encodedEmail}/apps/${encodedApp}`,
    'PUT',
    body,
  )
}

export async function deleteDeveloperApp(
  developerEmail: string,
  appNameOrId: string,
): Promise<void> {
  const { org, base } = requireApigeeConfig()
  const encodedEmail = encodeURIComponent(developerEmail)
  const encodedApp = encodeURIComponent(appNameOrId)
  await apigeeMutate<unknown>(
    `${base}/organizations/${org}/developers/${encodedEmail}/apps/${encodedApp}`,
    'DELETE',
  )
}

// --- Credential generation (Fase 4 — createCredential) ---

export type GenerateCredentialBody = {
  /**
   * Chave de consumidor — gerada pelo CLIENTE. O endpoint keys/create do Apigee
   * HML não gera a chave (exige consumerKey no corpo, senão 400 "ConsumerKey is
   * null"). Os produtos são vinculados num 2º passo (addApiProductsToDeveloperAppKey).
   */
  consumerKey: string
  /** Segredo de consumidor — gerado pelo cliente. */
  consumerSecret: string
  scopes?: string[]
}

/**
 * Cria uma credencial NOVA (consumerKey/secret fornecidos pelo cliente) num app
 * já existente via `.../keys/create`. NÃO vincula produtos — isso é feito num
 * segundo passo por `addApiProductsToDeveloperAppKey`. NÃO substitui as
 * credenciais existentes — adiciona mais uma ao app. `keyExpiresIn` NÃO é aceito
 * pelo Apigee HML neste endpoint (a chave fica sem expiração).
 */
export async function generateDeveloperAppCredential(
  developerEmail: string,
  appNameOrId: string,
  body: GenerateCredentialBody,
): Promise<ApigeeAppCredential> {
  const { org, base } = requireApigeeConfig()
  const encodedEmail = encodeURIComponent(developerEmail)
  const encodedApp = encodeURIComponent(appNameOrId)
  return apigeeMutate<ApigeeAppCredential>(
    `${base}/organizations/${org}/developers/${encodedEmail}/apps/${encodedApp}/keys/create`,
    'POST',
    body,
  )
}

/**
 * Vincula produtos a uma credencial existente (2º passo após keys/create) via
 * `POST .../keys/{consumerKey}` com `{ apiProducts }`. Sem isso a credencial
 * criada fica sem produtos associados.
 */
export async function addApiProductsToDeveloperAppKey(
  developerEmail: string,
  appNameOrId: string,
  consumerKey: string,
  apiProducts: string[],
): Promise<ApigeeAppCredential> {
  const { org, base } = requireApigeeConfig()
  const encodedEmail = encodeURIComponent(developerEmail)
  const encodedApp = encodeURIComponent(appNameOrId)
  const encodedKey = encodeURIComponent(consumerKey)
  return apigeeMutate<ApigeeAppCredential>(
    `${base}/organizations/${org}/developers/${encodedEmail}/apps/${encodedApp}/keys/${encodedKey}`,
    'POST',
    { apiProducts },
  )
}

// --- Credential mutations (Wave 7.2) ---

function credentialUrl(email: string, app: string, key: string): string {
  const { org, base } = requireApigeeConfig()
  return `${base}/organizations/${org}/developers/${encodeURIComponent(email)}/apps/${encodeURIComponent(app)}/keys/${encodeURIComponent(key)}`
}

/**
 * Revoga (status='revoked') uma credential. Apigee Edge-legacy usa
 * `POST .../keys/{key}?action=revoke` (action via query, sem body).
 * NOTA: status volta como `revoked`; credential continua existindo no
 * Apigee — para remover, usar `deleteDeveloperAppCredential`.
 */
export async function revokeDeveloperAppCredential(
  developerEmail: string,
  appNameOrId: string,
  consumerKey: string,
): Promise<ApigeeAppCredential> {
  const url = `${credentialUrl(developerEmail, appNameOrId, consumerKey)}?action=revoke`
  return apigeeMutate<ApigeeAppCredential>(url, 'POST')
}

/**
 * Apaga PERMANENTEMENTE uma credential. Operação destrutiva — usuário perde
 * o consumerKey/consumerSecret. Geralmente precede um regenerate.
 */
export async function deleteDeveloperAppCredential(
  developerEmail: string,
  appNameOrId: string,
  consumerKey: string,
): Promise<void> {
  const url = credentialUrl(developerEmail, appNameOrId, consumerKey)
  await apigeeMutate<unknown>(url, 'DELETE')
}

// --- Discovery (read-only) ---
//
// Leituras da Management API usadas pelo job de discovery. Read-only (ADC); o
// job é testado contra um cliente injetado — estes wrappers só fazem chamada
// real em runtime.

export type ApigeeDeployment = {
  apiProxy?: string
  revision?: string
  environment?: string
}

export type ListDeploymentsResponse = {
  deployments?: ApigeeDeployment[]
}

/** Nomes dos API proxies da org. Cobre o shape Edge (array) e X/hybrid ({proxies}). */
export async function listApiProxyNames(): Promise<string[]> {
  const { org, base } = requireApigeeConfig()
  const data = await apigeeGet<{ proxies?: { name?: string }[] } | string[]>(
    `${base}/organizations/${org}/apis`,
  )
  if (Array.isArray(data)) return data.filter((n): n is string => typeof n === 'string')
  return (data.proxies ?? []).map((p) => p.name ?? '').filter((n) => n.length > 0)
}

/** Nomes dos environments da org. */
export async function listEnvironmentNames(): Promise<string[]> {
  const { org, base } = requireApigeeConfig()
  const data = await apigeeGet<string[]>(`${base}/organizations/${org}/environments`)
  return Array.isArray(data) ? data.filter((n): n is string => typeof n === 'string') : []
}

/** Deployments (proxy↔environment↔revision) da org. */
export async function listApiDeployments(): Promise<ApigeeDeployment[]> {
  const { org, base } = requireApigeeConfig()
  const data = await apigeeGet<ListDeploymentsResponse>(`${base}/organizations/${org}/deployments`)
  return data.deployments ?? []
}
