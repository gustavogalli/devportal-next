import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'
import { ModuleStoreError, listModules, setModuleEnabled } from '@/lib/modules/store'

// Bloco 3 (extensões/módulos) — visão "Extend". GET lista as capacidades do
// portal com estado; POST liga/desliga um módulo opcional ({machineName, enabled}).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  auditLog({ endpoint: 'admin/extensions', action: 'read', userId: gate.user.id, requestId: gate.requestId })
  try {
    const modules = await listModules()
    return NextResponse.json({ modules }, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/extensions]', message, { requestId: gate.requestId })
    return NextResponse.json(
      { message: 'Extensões indisponíveis.', requestId: gate.requestId },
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

  const machineName = (rawBody as { machineName?: unknown })?.machineName
  const enabled = (rawBody as { enabled?: unknown })?.enabled
  if (typeof machineName !== 'string' || typeof enabled !== 'boolean') {
    return NextResponse.json(
      { message: 'Informe machineName (string) e enabled (boolean).', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  try {
    const updated = await setModuleEnabled(machineName, enabled)
    auditLog({
      endpoint: 'admin/extensions',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: machineName,
      metadata: { enabled },
    })
    return NextResponse.json(updated, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    if (err instanceof ModuleStoreError) {
      return NextResponse.json(
        { message: err.message, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/extensions] POST', message, { requestId: gate.requestId })
    return NextResponse.json(
      { message: 'Erro ao atualizar módulo.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
