import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { runAdminPlatformSyncDiscovery } from '@/lib/adminService'
import { AppsServiceError } from '@/lib/appsService'
import { auditLog } from '@/lib/auditLog'
import { jsonHeaders } from '@/lib/responseHeaders'

// Discovery do Platform Sync. Default = dry-run (sem mutação): planeja ações a
// partir do drift atual. Apply (dryRun=false) é recusado com 409 pelo service
// enquanto não houver job Node dedicado com lock/rollback e autorização.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type DiscoveryBody = {
  dryRun?: boolean
  createDraftDocs?: boolean
}

/** Lê o corpo opcional; ausente/invalido cai no dry-run seguro. */
async function readBody(request: Request): Promise<DiscoveryBody> {
  try {
    const raw = (await request.json()) as unknown
    if (typeof raw !== 'object' || raw === null) return {}
    return raw as DiscoveryBody
  } catch {
    return {}
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const body = await readBody(request)
  // Default seguro: dry-run, a menos que o cliente peça explicitamente false.
  const dryRun = body.dryRun === false ? false : true

  try {
    const result = await runAdminPlatformSyncDiscovery({ dryRun })
    auditLog({
      endpoint: 'admin/platform-sync/discovery',
      action: 'execute',
      userId: gate.user.id,
      requestId: gate.requestId,
      metadata: { dryRun },
    })
    return NextResponse.json(result, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    if (err instanceof AppsServiceError) {
      auditLog({
        endpoint: 'admin/platform-sync/discovery',
        action: 'execute',
        userId: gate.user.id,
        requestId: gate.requestId,
        metadata: { dryRun, blocked: err.statusCode },
      })
      return NextResponse.json(
        { message: err.message, errors: err.details, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/platform-sync/discovery]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Discovery indisponivel.', requestId: gate.requestId },
      { status: 502, headers: jsonHeaders(gate.requestId) },
    )
  }
}
