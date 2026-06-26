import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { getCatalogItemDetail } from '@/lib/catalogService'
import { isValidSlug } from '@/lib/validators'
import { jsonHeaders } from '@/lib/responseHeaders'

// GET /api/portal/catalog/slug/[slug] — detalhe do item pelo slug (path
// canônico), incluindo bodyHtml e o spec_meta completo da especificação.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ slug: string }> }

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
  const { slug } = await context.params
  if (!isValidSlug(slug)) {
    return NextResponse.json(
      { message: 'Slug inválido.' },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const item = await getCatalogItemDetail(user, slug)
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
    console.error('[api/portal/catalog/slug/[slug]]', message, {
      requestId,
      userId: user.id,
      slug,
    })
    return NextResponse.json(
      { message: 'Catalogo indisponivel.' },
      { status: 502, headers: jsonHeaders(requestId) },
    )
  }
}
