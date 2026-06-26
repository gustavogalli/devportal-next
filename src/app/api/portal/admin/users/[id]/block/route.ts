import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { toAdminUserRow } from '@/lib/adminService'
import {
  blockUser,
  AdminApprovalError,
} from '@/lib/auth/adminApprovalService'
import { usersStore } from '@/lib/usersStore'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'
import { approvalErrorStatus } from '../approvalErrorStatus'

// POST /api/portal/admin/users/[id]/block — bloqueia um usuário (status →
// blocked). Aceita `reason` opcional no body (sanitizado/truncado no service).
// Admin-gated; CSRF via proxy.ts (Origin===Host). Resposta sem hash de senha.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Lê `reason` do body de forma tolerante: corpo ausente/inválido → undefined. */
async function readReason(request: Request): Promise<string | undefined> {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return undefined
  }
  if (raw && typeof raw === 'object' && 'reason' in raw) {
    const reason = (raw as { reason?: unknown }).reason
    if (typeof reason === 'string' && reason.length > 0) return reason
  }
  return undefined
}

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const sizeError = checkBodySize(request, gate.requestId)
  if (sizeError) return sizeError

  const { id } = await ctx.params
  const reason = await readReason(request)

  try {
    const result = await blockUser(id, {
      userStore: usersStore,
      adminId: gate.user.id,
      requestId: gate.requestId,
      ...(reason !== undefined ? { reason } : {}),
    })
    return NextResponse.json(
      { user: toAdminUserRow(result.user) },
      { status: 200, headers: jsonHeaders(gate.requestId) },
    )
  } catch (err) {
    if (err instanceof AdminApprovalError) {
      return NextResponse.json(
        { message: err.message, code: err.code, requestId: gate.requestId },
        { status: approvalErrorStatus(err.code), headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/users/block]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    auditLog({
      endpoint: 'admin/users/block',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      metadata: { outcome: 'error' },
    })
    return NextResponse.json(
      { message: 'Erro ao bloquear o usuario.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
