import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { getAdminOverview } from '@/lib/adminService'
import { jsonHeaders } from '@/lib/responseHeaders'

// Phase 2 Wave 9 AD1 — port de `ReactPortalController::adminOverview`.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  try {
    const overview = await getAdminOverview()
    return NextResponse.json(overview, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/overview]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Painel admin indisponivel.' },
      { status: 502, headers: jsonHeaders(gate.requestId) },
    )
  }
}
