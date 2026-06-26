import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { getCatalogItemDetail } from '@/lib/catalogService'
import { isValidNid } from '@/lib/validators'
import { jsonHeaders } from '@/lib/responseHeaders'

// GET /api/portal/catalog/[id] — detalhe do item por id (nid serial),
// incluindo bodyHtml e o spec_meta completo derivado da especificação.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return NextResponse.json(
      { message: 'Autenticacao obrigatoria.' },
      { status: 401, headers: jsonHeaders(requestId) },
    )
  }
  const { id } = await context.params
  if (!isValidNid(id)) {
    return NextResponse.json(
      { message: 'ID inválido.' },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const item = await getCatalogItemDetail(user, id)
    if (!item) {
      return NextResponse.json(
        { message: 'Item nao encontrado no catalogo.' },
        { status: 404, headers: jsonHeaders(requestId) },
      )
    }
    return NextResponse.json(item, {
      status: 200,
      headers: jsonHeaders(requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/catalog/[id]]', message, {
      requestId,
      userId: user.id,
      id,
    })
    return NextResponse.json(
      { message: 'Catalogo indisponivel.' },
      { status: 502, headers: jsonHeaders(requestId) },
    )
  }
}
