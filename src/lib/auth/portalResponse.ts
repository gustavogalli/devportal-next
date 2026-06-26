import { NextResponse } from 'next/server'
import { generateXsrfToken, xsrfCookie } from '../responseHeaders'

// Contrato de resposta JSON dos endpoints de auth do portal (sessão, login,
// logout, recuperação de senha). Padroniza, num único ponto:
//   - corpo de erro `{ message, errors }`, com `errors` sem entradas vazias;
//   - cache não-armazenável (`no-store, no-cache, must-revalidate`) + correlação
//     `x-request-id`;
//   - cookie `XSRF-TOKEN` double-submit (não-HttpOnly, SameSite=Lax, Secure em
//     HTTPS), reemitido em toda resposta de auth para o frontend ecoar via
//     header em chamadas mutantes seguintes.

const AUTH_CACHE_CONTROL = 'no-store, no-cache, must-revalidate'

/** Cabeçalhos base das respostas de auth — cache não-armazenável + correlação. */
export function authHeaders(requestId: string): Record<string, string> {
  return {
    'Cache-Control': AUTH_CACHE_CONTROL,
    'x-request-id': requestId,
  }
}

/**
 * `true` quando a requisição chegou por HTTPS — usado para marcar o cookie
 * XSRF como `Secure`. Atrás do reverse proxy (TLS terminado localmente em
 * 127.0.0.1) o protocolo real chega em `x-forwarded-proto`; sem ele, usa o
 * protocolo da própria URL.
 */
export function isSecureRequest(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-proto')
  if (forwarded) {
    return forwarded.split(',')[0]?.trim().toLowerCase() === 'https'
  }
  try {
    return new URL(request.url).protocol === 'https:'
  } catch {
    return false
  }
}

export type FieldErrors = Record<string, string | string[]>

/**
 * Normaliza o mapa de erros de campo para o contrato `Record<string, string>`:
 * descarta entradas cujo valor é string vazia (campo sem erro); arrays têm os
 * vazios removidos e são juntados em uma única mensagem (e descartados se
 * ficarem vazios).
 */
export function filterFieldErrors(errors: FieldErrors): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [field, value] of Object.entries(errors)) {
    if (typeof value === 'string') {
      if (value !== '') out[field] = value
      continue
    }
    const nonEmpty = value.filter((v) => v !== '')
    if (nonEmpty.length > 0) out[field] = nonEmpty.join('; ')
  }
  return out
}

type AuthResponseOptions = {
  status?: number
  requestId: string
  /** Request da rota — usado para derivar `secure` quando não passado. */
  request?: Request
  /** Override explícito de `secure` (preferido em testes). */
  secure?: boolean
}

function resolveSecure(opts: AuthResponseOptions): boolean {
  if (typeof opts.secure === 'boolean') return opts.secure
  return opts.request ? isSecureRequest(opts.request) : false
}

/**
 * Builder canônico de resposta JSON de auth: serializa o payload, aplica os
 * headers de cache/correlação e emite o cookie `XSRF-TOKEN`.
 */
export function authJsonResponse(payload: unknown, opts: AuthResponseOptions): NextResponse {
  return NextResponse.json(payload, {
    status: opts.status ?? 200,
    headers: {
      ...authHeaders(opts.requestId),
      'Set-Cookie': xsrfCookie(generateXsrfToken(), resolveSecure(opts)),
    },
  })
}

/**
 * Resposta de erro padronizada — corpo `{ message, errors }` com os erros de
 * campo filtrados. Compartilha o builder de auth (cache + XSRF).
 */
export function errorResponse(
  message: string,
  errors: FieldErrors,
  status: number,
  opts: Omit<AuthResponseOptions, 'status'>,
): NextResponse {
  return authJsonResponse(
    { message, errors: filterFieldErrors(errors) },
    { ...opts, status },
  )
}
