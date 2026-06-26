import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { getWorkspace } from '@/lib/workspaceService'
import { jsonHeaders } from '@/lib/responseHeaders'

// Phase 2 Wave 6 — port de `ReactPortalController::workspace` (PHP linha 849).
// Path: GET /api/portal/workspace.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return NextResponse.json(
      { message: 'Autenticacao obrigatoria.' },
      { status: 401, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const ws = await getWorkspace(user)
    return NextResponse.json(ws, {
      status: 200,
      headers: jsonHeaders(requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/workspace]', message, { requestId, userId: user.id })
    return NextResponse.json(
      { message: 'Workspace indisponivel.' },
      { status: 502, headers: jsonHeaders(requestId) },
    )
  }
}
