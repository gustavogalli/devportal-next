import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { getAdminPlatformSync } from '@/lib/adminService'
import { auditLog } from '@/lib/auditLog'
import { jsonHeaders } from '@/lib/responseHeaders'

// Leitura agregada do Platform Sync (registry + inventário + drift + quality
// gates), read-only. Discovery/reconcile/escrita ficam em rotas próprias e só
// em modo dry-run/gated — esta rota nunca muta Apigee nem o catálogo.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  auditLog({
    endpoint: 'admin/platform-sync',
    action: 'read',
    userId: gate.user.id,
    requestId: gate.requestId,
  })

  try {
    const payload = await getAdminPlatformSync()
    return NextResponse.json(payload, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/platform-sync]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Platform sync indisponivel.', requestId: gate.requestId },
      { status: 502, headers: jsonHeaders(gate.requestId) },
    )
  }
}
