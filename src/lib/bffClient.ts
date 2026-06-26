import 'server-only'
import { headers as nextHeaders } from 'next/headers'

// Phase 3 Wave 12 — BFF client helper.
// Server components fazem fetch via este helper p/ chamar /api/portal/*
// internamente. Garante:
// - x-request-id propagation (correlação Cloud Logging)
// - Cookie passthrough (auth session quando Phase 5 NextAuth landed)
// - Error normalization (BffApiError com status code + message)
// - Cache-Control no-store (RBAC varia por user)
// - Timeout default + AbortSignal support
//
// IMPORTANTE: usado APENAS em Server Components (não client). Para client,
// usar `fetch('/api/portal/...')` direto via SWR/TanStack Query.

const DEFAULT_TIMEOUT_MS = 10_000

export class BffApiError extends Error {
  override readonly name = 'BffApiError'
  constructor(
    message: string,
    public readonly status: number,
    public readonly requestId: string | null,
    public readonly details?: unknown,
  ) {
    super(message)
  }
}

export type BffFetchOptions = {
  /** Default 10s. */
  timeoutMs?: number
  /** Pass to abort externally. */
  signal?: AbortSignal
  /** Default false; if true, retorna null em 401 (em vez de throw). */
  allowUnauthenticated?: boolean
  /** Override BFF base URL (test only). */
  baseUrl?: string
}

/**
 * Constrói URL absoluta para chamar /api/portal/* internamente.
 * Em SSR Next.js 16, fetch precisa de URL absoluta — não basta o path.
 *
 * ⚠️ SSRF: NUNCA derivar o destino do header `Host` do cliente (forjável). O
 * `bffJson` anexa o Cookie de sessão ao fetch; se o destino viesse do `Host`, um
 * request com `Host: attacker.tld` levaria o servidor a buscar
 * `https://attacker.tld/api/portal/*` COM o cookie da requisição (SSRF cego +
 * exfiltração de credencial). Chamadas internas vão SEMPRE para o loopback do
 * próprio processo Node (o Nginx fala com ele em `127.0.0.1:PORT`).
 */
async function buildBffUrl(path: string, baseUrl?: string): Promise<string> {
  const suffix = path.startsWith('/') ? path : `/${path}`
  if (baseUrl) {
    return `${baseUrl.replace(/\/+$/, '')}${suffix}`
  }
  const port = process.env.PORT ?? '3000'
  return `http://127.0.0.1:${port}${suffix}`
}

/**
 * Fetch a JSON resource from BFF. Throws BffApiError on non-2xx.
 *
 * Cookies (auth session) são propagados automaticamente via headers() helper
 * — Next 16 server components carregam o cookie header da request original.
 */
export async function bffJson<T>(
  path: string,
  options: BffFetchOptions = {},
): Promise<T> {
  const url = await buildBffUrl(path, options.baseUrl)
  const requestHeaders = await nextHeaders()
  const cookie = requestHeaders.get('cookie') ?? ''
  const requestId = requestHeaders.get('x-request-id') ?? ''

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  // Wave 12.1 fix (review 2026-06-16): event listener leak — addEventListener
  // sem remove acumula listeners no signal externo (memory leak após N requests).
  // Cleanup explícito em finally.
  const onExternalAbort = (): void => controller.abort()
  if (options.signal) {
    options.signal.addEventListener('abort', onExternalAbort)
  }

  let response: Response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...(requestId ? { 'x-request-id': requestId } : {}),
      },
      cache: 'no-store',
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onExternalAbort)
  }

  const responseRequestId = response.headers.get('x-request-id')

  if (response.status === 401 && options.allowUnauthenticated) {
    return null as unknown as T
  }

  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      // resposta sem body JSON — manter null
    }
    const message =
      (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : null) ?? `BFF erro HTTP ${response.status}`
    throw new BffApiError(message, response.status, responseRequestId, body)
  }

  return (await response.json()) as T
}
