import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { listCatalog } from '@/lib/catalogService'
import { jsonHeaders } from '@/lib/responseHeaders'

// Phase 2 Wave 4 — port de `ReactPortalController::catalog` (PHP linha 79).
// Path: GET /api/portal/catalog (Drupal headless via JSON:API).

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
    const response = await listCatalog(user)
    return NextResponse.json(response, {
      status: 200,
      headers: jsonHeaders(requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/catalog]', message, { requestId, userId: user.id })
    return NextResponse.json(
      { message: 'Catalogo indisponivel.' },
      { status: 502, headers: jsonHeaders(requestId) },
    )
  }
}
