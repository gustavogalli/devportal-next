import { NextResponse } from 'next/server'
import { confirmPasswordReset } from '@/lib/auth/confirmService'
import { decodePayload } from '@/lib/auth/payloadDecode'
import { jsonHeaders } from '@/lib/responseHeaders'
import { checkBodySize } from '@/lib/httpGuards'
import { isCrossSite, isSameOrigin } from '@/lib/sameOrigin'

// Confirmação de redefinição de senha (POST). Recebe { token, password } (form
// ou JSON), consome o token e grava a nova senha. Write-side gated (Phase 6.1)
// → 503 limpo. Token inválido/expirado → 400 genérico. Senha curta → 422.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Alinhado à política de cadastro (`registerInputSchema`: min 12) — antes era 8,
// permitindo redefinir para uma senha abaixo do mínimo do registro.
const MIN_PASSWORD = 12

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

  const sizeError = checkBodySize(request, requestId)
  if (sizeError) return sizeError

  // CSRF: rotas fora do proxy → guard de origem próprio (mesmo padrão do logout).
  if (isCrossSite(request) || !isSameOrigin(request)) {
    return NextResponse.json(
      { message: 'Origin inválido — requisição bloqueada por CSRF.' },
      { status: 403, headers: jsonHeaders(requestId) },
    )
  }

  const payload = await decodePayload(request)
  const token = typeof payload.token === 'string' ? payload.token.trim() : ''
  const password = typeof payload.password === 'string' ? payload.password : ''

  if (!token) {
    return NextResponse.json({ message: 'Token ausente.' }, { status: 400, headers: jsonHeaders(requestId) })
  }
  if (password.length < MIN_PASSWORD) {
    return NextResponse.json(
      { message: `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.` },
      { status: 422, headers: jsonHeaders(requestId) },
    )
  }

  const result = await confirmPasswordReset(token, password)
  if (result.ok) {
    return NextResponse.json({ reset: true }, { status: 200, headers: jsonHeaders(requestId) })
  }
  const status = result.code === 'UNAVAILABLE' ? 503 : 400
  return NextResponse.json({ message: result.message }, { status, headers: jsonHeaders(requestId) })
}
