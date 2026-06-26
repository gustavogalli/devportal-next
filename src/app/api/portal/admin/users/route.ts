import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { getAdminUsers } from '@/lib/adminService'
import { jsonHeaders } from '@/lib/responseHeaders'

// Inventário de pessoas (developers cadastrados) — admin-gated, read-only.
// Projeta o store de usuários num shape seguro (sem hash de senha).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  try {
    const users = await getAdminUsers()
    return NextResponse.json(users, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/users]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Inventario de pessoas indisponivel.' },
      { status: 502, headers: jsonHeaders(gate.requestId) },
    )
  }
}
