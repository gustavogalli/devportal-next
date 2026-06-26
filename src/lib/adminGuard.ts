import { NextResponse } from 'next/server'
import { getCurrentUser, isAdmin, type CurrentUser } from './auth'

// Wave 9 — gate compartilhado para todas as rotas /api/portal/admin/*.
// Wave 9.1 review 403-MESSAGE: requestId echoed back para correlação ops.

export type AdminGateResult =
  | { ok: true; user: CurrentUser; requestId: string }
  | { ok: false; response: NextResponse }

export type AdminGateAsyncResult = Promise<AdminGateResult>

export async function adminGate(request: Request): AdminGateAsyncResult {
  // RT-05 fix (review 2026-06-16): fallback UUID em vez de '-' (defense-in-depth
  // — proxy injeta x-request-id, mas se ele falhar/for bypassed, ops perde
  // correlação. UUID garante traceability mesmo sem proxy upstream).
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { message: 'Autenticacao obrigatoria.', requestId },
        { status: 401, headers: { 'x-request-id': requestId } },
      ),
    }
  }
  if (!isAdmin(user)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          message: 'Acesso restrito a administradores.',
          requestId,
          reason: 'role_check_failed',
        },
        { status: 403, headers: { 'x-request-id': requestId } },
      ),
    }
  }
  return { ok: true, user, requestId }
}
