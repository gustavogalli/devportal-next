import type { NextResponse } from 'next/server'
import { signOut } from '@/auth'
import { isCrossSite, isSameOrigin } from '@/lib/sameOrigin'
import { authJsonResponse, errorResponse, isSecureRequest } from '@/lib/auth/portalResponse'

// POST /api/react-auth/logout — encerra a sessão do portal.
// Contrato: 200 {authenticated:false, user:null}. Guard CSRF same-origin
// próprio (rotas de auth ficam fora do CSRF do proxy). Cache não-armazenável e
// cookie XSRF reemitidos pelo builder de resposta de auth.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Nomes default do cookie de sessão do NextAuth (estratégia JWT, sem
// customização). Expirados explicitamente na resposta para garantir o fim da
// sessão de forma determinística — o prefixo `__Secure-` exige o atributo
// Secure para o browser aceitar a sobrescrita.
const SESSION_COOKIE_BASENAME = 'authjs.session-token'

function expiredSessionCookies(secure: boolean): string[] {
  const cookies = [
    `${SESSION_COOKIE_BASENAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  ]
  if (secure) {
    cookies.push(
      `__Secure-${SESSION_COOKIE_BASENAME}=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0`,
    )
  }
  return cookies
}

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

  if (isCrossSite(request) || !isSameOrigin(request)) {
    return errorResponse('Origin invalido — requisicao bloqueada por CSRF.', {}, 403, {
      requestId,
      request,
    })
  }

  // Encerra a sessão NextAuth (JWT). Fail-soft: ausência de sessão não é erro.
  await signOut({ redirect: false }).catch(() => {})

  const response = authJsonResponse(
    { authenticated: false, user: null },
    { status: 200, requestId, request },
  )
  for (const cookie of expiredSessionCookies(isSecureRequest(request))) {
    response.headers.append('Set-Cookie', cookie)
  }
  return response
}
