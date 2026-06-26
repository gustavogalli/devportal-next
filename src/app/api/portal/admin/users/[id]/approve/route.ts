import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { toAdminUserRow } from '@/lib/adminService'
import {
  approveUser,
  AdminApprovalError,
} from '@/lib/auth/adminApprovalService'
import { usersStore } from '@/lib/usersStore'
import { getMailer } from '@/lib/mailer'
import { getEnv } from '@/lib/env'
import { auditLog } from '@/lib/auditLog'
import { jsonHeaders } from '@/lib/responseHeaders'
import { approvalErrorStatus } from '../approvalErrorStatus'

// POST /api/portal/admin/users/[id]/approve — aprova um cadastro pendente
// (pending+email verificado → active) e dispara o e-mail de boas-vindas.
// Admin-gated; CSRF via proxy.ts (Origin===Host). Resposta projeta um shape
// seguro do usuário (sem hash de senha).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const { id } = await ctx.params

  try {
    const env = getEnv()
    const result = await approveUser(id, {
      userStore: usersStore,
      mailer: getMailer(),
      baseUrl: env.NEXTAUTH_URL ?? 'http://localhost:3000',
      adminId: gate.user.id,
      requestId: gate.requestId,
    })
    return NextResponse.json(
      { user: toAdminUserRow(result.user), mailQueued: result.mailQueued },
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
    console.error('[api/portal/admin/users/approve]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    auditLog({
      endpoint: 'admin/users/approve',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      metadata: { outcome: 'error' },
    })
    return NextResponse.json(
      { message: 'Erro ao aprovar o usuario.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
