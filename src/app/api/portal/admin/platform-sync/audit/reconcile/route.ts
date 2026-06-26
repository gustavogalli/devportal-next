import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { reconcilePlatformAudit } from '@/lib/platformAudit/reconcile'
import { jsonHeaders } from '@/lib/responseHeaders'

// Reconciliação de auditoria de plataforma, disparada pelo admin. Sincroniza os
// alertas ativos a partir do drift/quality-gate atuais e registra o evento do
// run nas 4 tabelas Node-owned. Não muta Apigee nem o catálogo.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  try {
    const result = await reconcilePlatformAudit('admin')
    auditLog({
      endpoint: 'admin/platform-sync/audit/reconcile',
      action: 'execute',
      userId: gate.user.id,
      requestId: gate.requestId,
      metadata: {
        runId: result.runId,
        driftAlerts: result.summary.driftAlerts,
        qualityGateAlerts: result.summary.qualityGateAlerts,
      },
    })
    return NextResponse.json(result, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/platform-sync/audit/reconcile]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Reconciliacao de auditoria indisponivel.', requestId: gate.requestId },
      { status: 502, headers: jsonHeaders(gate.requestId) },
    )
  }
}
