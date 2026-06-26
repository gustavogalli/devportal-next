import { NextResponse } from 'next/server'
import { confirmEmailVerification } from '@/lib/auth/confirmService'
import { decodePayload } from '@/lib/auth/payloadDecode'
import { jsonHeaders } from '@/lib/responseHeaders'
import { checkBodySize } from '@/lib/httpGuards'
import { isCrossSite, isSameOrigin } from '@/lib/sameOrigin'

// Confirmação de verificação de e-mail (POST). Recebe { token } (form ou JSON),
// consome o token de uso único e marca o e-mail como verificado. Write-side
// gated (Phase 6.1) → 503 limpo. Token inválido/expirado → 400 genérico.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

  const sizeError = checkBodySize(request, requestId)
  if (sizeError) return sizeError

  // CSRF: estas rotas não passam pelo proxy → guard de origem próprio (mesmo
  // padrão do logout). O form é same-origin; um POST cross-site é bloqueado.
  if (isCrossSite(request) || !isSameOrigin(request)) {
    return NextResponse.json(
      { message: 'Origin inválido — requisição bloqueada por CSRF.', verified: false },
      { status: 403, headers: jsonHeaders(requestId) },
    )
  }

  const payload = await decodePayload(request)
  const token = typeof payload.token === 'string' ? payload.token.trim() : ''

  if (!token) {
    return NextResponse.json({ message: 'Token ausente.', verified: false }, { status: 400, headers: jsonHeaders(requestId) })
  }

  const result = await confirmEmailVerification(token)
  if (result.ok) {
    return NextResponse.json({ verified: true }, { status: 200, headers: jsonHeaders(requestId) })
  }
  const status = result.code === 'UNAVAILABLE' ? 503 : 400
  return NextResponse.json({ message: result.message, verified: false }, { status, headers: jsonHeaders(requestId) })
}
