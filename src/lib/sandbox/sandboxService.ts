import { isIP } from 'node:net'
import { z } from 'zod'
import type { CurrentUser } from '../auth'
import { getCatalogItemById } from '../catalogService'
import { loadOpenApiSpecForCatalogItem } from '../openapiRegistry'
import { AppsServiceError } from '../appsService'
import type { OpenApiDocument } from '../spec/types'
import {
  buildSandboxQueryString,
  findOperation,
  listServerUrls,
  resolvePathTemplate,
  sanitizeUrlForOutput,
} from './specUtils'
import { filterSandboxHeaders } from './headerPolicy'
import {
  resolveSandboxDestination,
  type DestinationProduct,
  type SandboxDestination,
} from './destination'
import { isSandboxUrlAllowed, type DnsLookup } from './ssrfGuard'

// Orquestrador do sandbox/try-it: valida o request, resolve o destino e executa
// a chamada ao upstream com hardening de segurança.
//
// Política de segurança (cumulativa):
// 1. Auth obrigatória (route handler)
// 2. Catalog item check (partner access via getCatalogItemById)
// 3. Body size cap 64 KiB (constante SANDBOX_MAX_BODY_BYTES)
// 4. Zod schema valida estrutura do request
// 5. serverUrl deve estar em spec.servers[]
// 6. Operação (path+method) deve existir em spec.paths
// 7. SSRF guard: somente HTTPS + suffix `.dasa.com.br` (localhost só dev)
// 8. Timeout 15s; abort via AbortController
// 9. Response truncada a 64 KiB

export const SANDBOX_MAX_BODY_BYTES = 65_536
export const SANDBOX_RESPONSE_PREVIEW_BYTES = 65_536
export const SANDBOX_TIMEOUT_MS = 15_000

export const sandboxRequestSchema = z
  .object({
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']),
    serverUrl: z.string().url(),
    path: z.string().regex(/^\/.*/, 'Path deve começar com /'),
    headers: z.record(z.string(), z.string()).default({}),
    query: z.record(z.string(), z.string()).default({}),
    pathParams: z.record(z.string(), z.string()).default({}),
    body: z.string().max(SANDBOX_MAX_BODY_BYTES).default(''),
    contentType: z.string().default(''),
  })
  .strict()

export type SandboxRequest = z.infer<typeof sandboxRequestSchema>

export type SandboxResponse = {
  status: number
  /** Mantido por compatibilidade; igual a `reasonPhrase`. */
  statusText: string
  /** Reason phrase HTTP da resposta. */
  reasonPhrase: string
  url: string
  latencyMs: number
  headers: Record<string, string>
  body: string
  truncated: boolean
  /** Destino resolvido (host/environment/proxies/products/operation). */
  destination: SandboxDestination
}

export type RunSandboxOptions = {
  fetchImpl?: typeof fetch
  dnsLookup?: DnsLookup
  /** Portal rodando em HML (fallback de environment + default DNS override). */
  isHmlPortal?: boolean
  /** Overrides de DNS por host (STATE) — substitui o default HML. */
  dnsOverrides?: Record<string, string>
  /** Produtos Apigee já carregados, p/ enriquecer proxies/environments. */
  products?: DestinationProduct[]
}

/**
 * Executa o sandbox — orchestrator.
 * Lança `AppsServiceError` (reusa classe) com statusCode 4xx/5xx apropriado.
 */
export async function runSandbox(
  user: CurrentUser,
  apidocNid: string,
  rawRequest: unknown,
  options: RunSandboxOptions = {},
): Promise<SandboxResponse> {
  // 1. Catalog item check (permission)
  const item = await getCatalogItemById(user, apidocNid)
  if (!item) {
    throw new AppsServiceError('API nao encontrada ou nao liberada.', 404)
  }

  // 2. Validate request body (Zod)
  const parsed = sandboxRequestSchema.safeParse(rawRequest)
  if (!parsed.success) {
    throw new AppsServiceError(
      'Body invalido.',
      400,
      Object.fromEntries(
        Object.entries(parsed.error.flatten().fieldErrors).map(([k, v]) => [
          k,
          Array.isArray(v) ? v.join(', ') : String(v),
        ]),
      ),
    )
  }
  const req = parsed.data

  // 3. Load spec — registry local (store MySQL → arquivo content/openapi/hml/...)
  //    via `loadOpenApiSpecForCatalogItem`.
  const spec = await loadOpenApiSpecForCatalogItem({
    id: item.id,
    slug: item.slug,
    title: item.title,
  })
  if (!spec) {
    throw new AppsServiceError('Esta API nao possui spec disponivel para sandbox.', 422)
  }

  // 4. Validate server URL
  const allowedServers = listServerUrls(spec)
  if (allowedServers.length === 0) {
    throw new AppsServiceError(
      'A spec desta API nao declara servidores utilizaveis.',
      422,
    )
  }
  const serverNoSlash = req.serverUrl.replace(/\/+$/, '')
  if (!allowedServers.includes(serverNoSlash)) {
    throw new AppsServiceError(
      'O servidor selecionado nao faz parte da spec desta API.',
      422,
    )
  }

  // 5. Operation must exist in spec
  const operation = findOperation(spec, req.path, req.method)
  if (!operation) {
    throw new AppsServiceError('A operacao solicitada nao existe nesta spec.', 422)
  }

  // 6. Resolve path template
  const resolvedPath = resolvePathTemplate(req.path, req.pathParams)
  if (resolvedPath.includes('{')) {
    throw new AppsServiceError(
      'Preencha todos os parametros de rota antes de executar.',
      422,
    )
  }

  // 7. Resolve destination (host/environment/proxies/products/dnsOverride) —
  //    port de `resolveSandboxDestination`. Fornece os `allowedHosts` ao guard.
  const specDoc = spec as unknown as OpenApiDocument
  const destination = resolveSandboxDestination(
    specDoc,
    serverNoSlash,
    req.path,
    req.method,
    {
      isHmlPortal: options.isHmlPortal,
      dnsOverrides: options.dnsOverrides,
      products: options.products,
      slug: item.slug,
      label: item.title,
    },
  )
  if (!destination.allowed) {
    throw new AppsServiceError(
      'O destino nao foi resolvido pelo registry OpenAPI/Apigee.',
      422,
      { reason: destination.reason },
    )
  }

  // 8. Build full URL with query string (codificação RFC 3986 — SBX-URL-BUILD).
  let url = `${serverNoSlash}${resolvedPath}`
  const qs = buildSandboxQueryString(req.query)
  if (qs !== '') {
    url += (url.includes('?') ? '&' : '?') + qs
  }

  // 9. SSRF guard — resolve DNS e bloqueia rebinding, usando os `allowedHosts`
  //    do destination resolvido (fiel ao `isSandboxUrlAllowed($url, $destination)`).
  const check = await isSandboxUrlAllowed(url, {
    allowedHosts: destination.allowedHosts ?? [],
    lookup: options.dnsLookup,
  })
  if (!check.allowed) {
    throw new AppsServiceError('O destino da chamada nao esta liberado.', 422)
  }

  // DNS pinning — sem isto o `fetch` re-resolveria o DNS no connect (TOCTOU
  // rebinding: o guard valida um IP, a conexão usa outro). O dispatcher força a
  // conexão nos IPs já validados, preservando o hostname para SNI/cert. Se há
  // `dnsOverride` (configuração/default HML, IP já validado público), ele tem
  // precedência — fixa o IP de destino da conexão.
  const pinnedIps =
    destination.dnsOverride && destination.dnsOverride !== ''
      ? [destination.dnsOverride]
      : check.pinnedIps
  const dispatcher =
    !options.fetchImpl && pinnedIps.length > 0
      ? await createPinnedDispatcher(pinnedIps)
      : undefined

  try {
    // 9. Make request with timeout
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), SANDBOX_TIMEOUT_MS)
    const fetchFn = options.fetchImpl ?? fetch
    const startedAt = Date.now()
    let response: Response
    try {
      const filteredHeaders = filterSandboxHeaders(
        req.headers,
        operation as unknown as Record<string, unknown>,
        specDoc,
      )
      const init: RequestInit = {
        method: req.method,
        headers: req.contentType && !filteredHeaders['Content-Type']
          ? { ...filteredHeaders, 'Content-Type': req.contentType }
          : filteredHeaders,
        signal: controller.signal,
      }
      if (req.body && !['GET', 'HEAD'].includes(req.method)) {
        init.body = req.body
      }
      if (dispatcher) {
        ;(init as RequestInit & { dispatcher?: unknown }).dispatcher = dispatcher
      }
      response = await fetchFn(url, init)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      throw new AppsServiceError(
        `A chamada para a API falhou antes de receber resposta: ${message}`,
        502,
        { url: sanitizeUrlForOutput(url) },
        err,
      )
    } finally {
      clearTimeout(timer)
    }
    const latencyMs = Date.now() - startedAt

    // 10. Format response (truncar body + pretty-print de JSON)
    const responseHeaders: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value
    })
    let body = await response.text()
    let truncated = false
    if (body.length > SANDBOX_RESPONSE_PREVIEW_BYTES) {
      body = body.slice(0, SANDBOX_RESPONSE_PREVIEW_BYTES)
      truncated = true
    }
    body = prettyPrintJsonBody(body, responseHeaders)

    return {
      status: response.status,
      statusText: response.statusText,
      reasonPhrase: response.statusText,
      url: sanitizeUrlForOutput(url),
      latencyMs,
      headers: responseHeaders,
      body,
      truncated,
      destination,
    }
  } finally {
    if (dispatcher) await dispatcher.destroy().catch(() => {})
  }
}

/**
 * Pretty-print do corpo da resposta quando o Content-Type é JSON. Mantém o
 * corpo cru se não parsear (ex.: corpo truncado vira JSON inválido) ou se não
 * for objeto/array.
 */
function prettyPrintJsonBody(body: string, headers: Record<string, string>): string {
  const contentType = (headers['Content-Type'] ?? headers['content-type'] ?? '').toLowerCase()
  if (!contentType.includes('application/json')) return body
  try {
    const decoded: unknown = JSON.parse(body)
    if (decoded !== null && typeof decoded === 'object') {
      return JSON.stringify(decoded, null, 2)
    }
  } catch {
    // corpo não-JSON (ou truncado) — mantém cru
  }
  return body
}

/**
 * Cria um dispatcher undici que pina a conexão nos IPs já validados pelo guard
 * (DNS pinning anti-rebinding). Mantém o hostname original — SNI e validação de
 * certificado seguem corretos. Import dinâmico p/ manter undici fora do graph
 * de módulos que não fazem a chamada real.
 */
async function createPinnedDispatcher(
  ips: string[],
): Promise<{ destroy(): Promise<void> }> {
  const { Agent } = await import('undici')
  const primary = ips[0] as string
  const family = isIP(primary)
  return new Agent({
    connect: {
      lookup: (_hostname, opts, callback) => {
        if (opts && (opts as { all?: boolean }).all) {
          ;(callback as unknown as (e: Error | null, a: Array<{ address: string; family: number }>) => void)(
            null,
            [{ address: primary, family }],
          )
        } else {
          ;(callback as unknown as (e: Error | null, a: string, f: number) => void)(
            null,
            primary,
            family,
          )
        }
      },
    },
  })
}
