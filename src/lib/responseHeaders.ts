// Helper compartilhado para headers HTTP padrão das routes /api/portal/*.
//
// Review 2026-06-16 (RT-01/04/08): x-request-id estava sendo omitido de
// respostas de error/204 em vários routes. Ops perdia correlação no Cloud
// Logging. Este helper força a padronização de headers JSON em respostas
// success E error.
//
// Per AGENTS.md: todos os endpoints /api/portal/* devem ter Cache-Control:
// no-store (RBAC varia por user, backend tem LRU). x-request-id é injetado
// pelo proxy.ts (Next 16 middleware) — fallback UUID p/ defense-in-depth.

/**
 * Headers padrão para responses JSON portal — Cache-Control + x-request-id.
 * Use em todas as responses (success, error, 204) para garantir correlação.
 */
export function jsonHeaders(requestId: string): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    'x-request-id': requestId,
  }
}

/**
 * Apenas o x-request-id — para casos onde Cache-Control não se aplica
 * (e.g., responses 204 No Content que não cacheiam por design HTTP).
 */
export function correlationHeaders(requestId: string): Record<string, string> {
  return { 'x-request-id': requestId }
}

/**
 * Headers para respostas do sandbox/try-it — Cache-Control belt-and-suspenders
 * (`no-store, no-cache, must-revalidate`, SBX-CACHE-NOSTORE). A resposta espelha
 * dados de um upstream chamado com a credencial do usuário; nenhuma camada deve
 * cachear.
 */
export function sandboxHeaders(requestId: string): Record<string, string> {
  return {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'x-request-id': requestId,
  }
}

// ---- XSRF double-submit ----
//
// O portal emite um cookie `XSRF-TOKEN` (não-HttpOnly, SameSite=Lax) que o
// frontend lê via JS e reenvia no header `X-XSRF-TOKEN`; o proxy.ts faz o alias
// `X-XSRF-TOKEN` → `X-CSRF-Token`. A defesa primária de CSRF segue sendo o
// Origin===Host em proxy.ts; o cookie estabelece o contrato double-submit que a
// validação token-based (via NextAuth) vai exigir.

export const XSRF_COOKIE_NAME = 'XSRF-TOKEN'

/**
 * Gera um token XSRF opaco (256 bits, hex). Usa Web Crypto — disponível tanto no
 * runtime nodejs quanto no edge, sem importar `node:crypto`.
 */
export function generateXsrfToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Monta o valor do header `Set-Cookie` do XSRF-TOKEN. `Path=/`, `SameSite=Lax`,
 * **sem** `HttpOnly` (o frontend precisa ler), `Secure` apenas quando HTTPS.
 */
export function xsrfCookie(token: string, secure: boolean): string {
  const attrs = [`${XSRF_COOKIE_NAME}=${token}`, 'Path=/', 'SameSite=Lax']
  if (secure) attrs.push('Secure')
  return attrs.join('; ')
}

/**
 * `Secure` só quando a requisição chega por HTTPS. Atrás do reverse proxy (TLS
 * terminado em 127.0.0.1) o protocolo real vem em `x-forwarded-proto`; sem ele,
 * usa o protocolo da própria URL.
 */
function requestIsSecure(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-proto')
  if (forwarded) return forwarded.split(',')[0]?.trim().toLowerCase() === 'https'
  try {
    return new URL(request.url).protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * APPS-RESPONSE-XSRF-NOSTORE — headers JSON do portal (`Cache-Control: no-store`
 * + `x-request-id`) **mais** o cookie `XSRF-TOKEN` reemitido, para o frontend
 * ecoar o token (double-submit) nas chamadas mutantes seguintes.
 */
export function jsonHeadersWithXsrf(
  requestId: string,
  request: Request,
): Record<string, string> {
  return {
    ...jsonHeaders(requestId),
    'Set-Cookie': xsrfCookie(generateXsrfToken(), requestIsSecure(request)),
  }
}
