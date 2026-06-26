import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { getCatalogItemSpec } from '@/lib/catalogService'
import { isValidNid } from '@/lib/validators'
import { jsonHeaders } from '@/lib/responseHeaders'

// GET /api/portal/catalog/[id]/spec — documento OpenAPI cru do item (alvo de
// `specUrl`), com a mesma política de autenticação e partner access do detalhe.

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
    const result = await getCatalogItemSpec(user, id)
    if (!result) {
      return NextResponse.json(
        { message: 'Especificacao nao encontrada.' },
        { status: 404, headers: jsonHeaders(requestId) },
      )
    }
    return new NextResponse(result.spec, {
      status: 200,
      headers: {
        'Content-Type': result.contentType,
        'Cache-Control': 'no-store',
        'x-request-id': requestId,
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/catalog/[id]/spec]', message, {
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
