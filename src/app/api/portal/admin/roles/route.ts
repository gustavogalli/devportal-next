import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'
import { RoleStoreError, createRole, listRoles } from '@/lib/access/rolesStore'

// Bloco 3 (papéis & permissões) — coleção de papéis. GET lista; POST cria papel
// custom (permissões saneadas contra o catálogo no store).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  auditLog({ endpoint: 'admin/roles', action: 'read', userId: gate.user.id, requestId: gate.requestId })
  try {
    const roles = await listRoles()
    return NextResponse.json({ roles }, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/roles]', message, { requestId: gate.requestId })
    return NextResponse.json(
      { message: 'Papéis indisponíveis.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const sizeError = checkBodySize(request, gate.requestId)
  if (sizeError) return sizeError

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { message: 'Body inválido (JSON).', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  try {
    const created = await createRole(rawBody)
    auditLog({
      endpoint: 'admin/roles',
      action: 'create',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: created.id,
      metadata: { machineName: created.machineName },
    })
    return NextResponse.json(created, { status: 201, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    if (err instanceof RoleStoreError) {
      return NextResponse.json(
        { message: err.message, errors: err.details, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/roles] POST', message, { requestId: gate.requestId })
    return NextResponse.json(
      { message: 'Erro ao salvar papel.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
