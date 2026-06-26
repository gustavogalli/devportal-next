import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { jsonHeaders } from '@/lib/responseHeaders'
import { isValidSearchKind } from '@/lib/search/ranking'
import { searchPortal } from '@/lib/search/searchService'

// Bloco 4 (busca avançada) — GET /api/portal/search?q=&kind=&category=. Pública:
// busca conteúdo publicado (docs/blog/faq/páginas) sempre e APIs do catálogo só
// quando há usuário autenticado (o serviço resolve o acesso). Sempre 200 (q vazia
// devolve resposta vazia), 502 em falha. Nunca 401 — anônimo busca conteúdo público.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_QUERY_LENGTH = 200

export async function GET(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  const params = new URL(request.url).searchParams
  const q = (params.get('q') ?? '').slice(0, MAX_QUERY_LENGTH)
  const kindParam = params.get('kind')
  const kind = isValidSearchKind(kindParam) ? kindParam : null
  const category = params.get('category')?.trim() || null

  try {
    const response = await searchPortal({ q, user, kind, category })
    return NextResponse.json(response, { status: 200, headers: jsonHeaders(requestId) })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/search]', message, { requestId })
    return NextResponse.json(
      { message: 'Busca indisponível.', requestId },
      { status: 502, headers: jsonHeaders(requestId) },
    )
  }
}
