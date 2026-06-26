import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize, MAX_CONTENT_BODY_BYTES } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'
import {
  CONTENT_TYPES,
  ContentStoreError,
  createContent,
  listContentForAdmin,
  toAdminContentListItem,
  type ContentType,
} from '@/lib/content/store'

// CMS Increment 2 — coleção de conteúdo editorial gerenciável (blog/docs/faq/
// páginas). GET lista TODOS os itens (publicados + rascunhos, ao contrário do
// público), com filtro opcional `?type=`. POST cria um item (rascunho por
// padrão; publicar passa pelo schema do store). Reusa o store Node-owned.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function isContentType(value: string): value is ContentType {
  return (CONTENT_TYPES as readonly string[]).includes(value)
}

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const typeParam = new URL(request.url).searchParams.get('type')
  if (typeParam !== null && !isContentType(typeParam)) {
    return NextResponse.json(
      { message: 'Tipo de conteúdo inválido.', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  auditLog({ endpoint: 'admin/content', action: 'read', userId: gate.user.id, requestId: gate.requestId })

  try {
    const items = (await listContentForAdmin(typeParam ?? undefined)).map(toAdminContentListItem)
    return NextResponse.json({ items }, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/content]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Conteúdo indisponível.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const sizeError = checkBodySize(request, gate.requestId, MAX_CONTENT_BODY_BYTES)
  if (sizeError) return sizeError

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { message: 'Body inválido (JSON).', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  try {
    const created = await createContent(rawBody, gate.user.id)
    auditLog({
      endpoint: 'admin/content',
      action: 'create',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: created.id,
      metadata: { type: created.type, status: created.status },
    })
    return NextResponse.json(created, { status: 201, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    if (err instanceof ContentStoreError) {
      return NextResponse.json(
        { message: err.message, errors: err.details, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/content] POST', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Erro ao salvar conteúdo.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
