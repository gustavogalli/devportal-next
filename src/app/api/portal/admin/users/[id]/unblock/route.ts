import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { toAdminUserRow } from '@/lib/adminService'
import {
  unblockUser,
  AdminApprovalError,
} from '@/lib/auth/adminApprovalService'
import { usersStore } from '@/lib/usersStore'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'
import { approvalErrorStatus } from '../approvalErrorStatus'

// POST /api/portal/admin/users/[id]/unblock — desbloqueia um usuário (status →
// pending|active). Aceita `previousStatus` opcional ('pending'|'active') no body;
// sem ele, o service deriva de emailVerified. Admin-gated; CSRF via proxy.ts.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Lê `previousStatus` do body de forma tolerante. Só aceita os valores válidos
 * para retorno ('pending'|'active'); qualquer outra coisa (inclusive 'blocked',
 * que o service rejeitaria) vira undefined → o service deriva o destino.
 */
async function readPreviousStatus(
  request: Request,
): Promise<'pending' | 'active' | undefined> {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return undefined
  }
  if (raw && typeof raw === 'object' && 'previousStatus' in raw) {
    const value = (raw as { previousStatus?: unknown }).previousStatus
    if (value === 'pending' || value === 'active') return value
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
  const previousStatus = await readPreviousStatus(request)

  try {
    const result = await unblockUser(id, {
      userStore: usersStore,
      adminId: gate.user.id,
      requestId: gate.requestId,
      ...(previousStatus !== undefined ? { previousStatus } : {}),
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
    console.error('[api/portal/admin/users/unblock]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    auditLog({
      endpoint: 'admin/users/unblock',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      metadata: { outcome: 'error' },
    })
    return NextResponse.json(
      { message: 'Erro ao desbloquear o usuario.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
