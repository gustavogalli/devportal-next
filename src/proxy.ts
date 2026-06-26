import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { isCrossSite, isSameOrigin } from './lib/sameOrigin'

// Next.js 16 — `proxy.ts` é o sucessor de `middleware.ts` (deprecated).
//
// Proteção CSRF das rotas mutantes de `/api/portal/*`.
//
// Estratégia: **Origin / Host check** — mesmo pattern que o Next.js usa
// internamente para Server Actions (vide
// https://nextjs.org/blog/security-nextjs-server-components-actions). Browsers
// modernos sempre enviam Origin em métodos mutantes; se faltar OU não bater com
// Host, rejeita 403 (com fallback para Referer e bloqueio por Sec-Fetch-Site).
// A lógica same-origin vive em `lib/sameOrigin.ts`, compartilhada com os route
// handlers de auth mutantes (ex.: logout).
//
// O cookie XSRF-TOKEN + alias estabelecem o contrato double-submit; a validação
// token-based plena entra com a integração de auth (NextAuth). Origin check é a
// defesa primária e cobre os cenários atuais sem complexidade adicional.
//
// Mantemos:
//  - X-Request-ID em request E response (correlation ID p/ Cloud Logging)
//
// `/api/auth/*` fica de fora — o NextAuth manda CSRF próprio.

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// XSRF header alias. O frontend lê o cookie XSRF-TOKEN e o reenvia em
// `X-XSRF-TOKEN`; aqui copiamos para `X-CSRF-Token` (sem sobrescrever um já
// presente) para o handler downstream.
export function applyXsrfHeaderAlias(headers: Headers): void {
  if (!headers.has('x-csrf-token') && headers.has('x-xsrf-token')) {
    headers.set('x-csrf-token', headers.get('x-xsrf-token') ?? '')
  }
}

function isProtectedApiPath(pathname: string): boolean {
  // /api/portal/* protegido por CSRF. /api/auth/* usa CSRF próprio do NextAuth.
  // /api/health não é mutante (só GET/HEAD).
  return pathname.startsWith('/api/portal/')
}

export function proxy(request: NextRequest): NextResponse {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

  if (MUTATING_METHODS.has(request.method) && isProtectedApiPath(new URL(request.url).pathname)) {
    // Sec-Fetch-Site === 'cross-site' é sinal explícito de navegação cross-site
    // — bloqueia antes do Origin check.
    if (isCrossSite(request) || !isSameOrigin(request)) {
      return NextResponse.json(
        { message: 'Origin invalido — requisicao bloqueada por CSRF.' },
        {
          status: 403,
          headers: { 'x-request-id': requestId },
        },
      )
    }
  }

  const downstreamHeaders = new Headers(request.headers)
  downstreamHeaders.set('x-request-id', requestId)
  applyXsrfHeaderAlias(downstreamHeaders)
  const response = NextResponse.next({ request: { headers: downstreamHeaders } })
  response.headers.set('x-request-id', requestId)
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/health).*)'],
}
