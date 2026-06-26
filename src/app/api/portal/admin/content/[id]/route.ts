import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize, MAX_CONTENT_BODY_BYTES } from '@/lib/httpGuards'
import { correlationHeaders, jsonHeaders } from '@/lib/responseHeaders'
import { isValidContentId } from '@/lib/validators'
import {
  ContentStoreError,
  deleteContent,
  getContentById,
  updateContent,
} from '@/lib/content/store'

// CMS Increment 2 — item de conteúdo editorial. GET inclui rascunho (admin).
// PUT é patch parcial (só os campos enviados; publicar/despublicar via `status`).
// DELETE remove. Erros do store viram o statusCode correto (404/422).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

function invalidId(requestId: string): NextResponse {
  return NextResponse.json(
    { message: 'ID inválido.', requestId },
    { status: 400, headers: jsonHeaders(requestId) },
  )
}

function storeError(err: unknown, requestId: string, userId: string, id: string): NextResponse {
  if (err instanceof ContentStoreError) {
    return NextResponse.json(
      { message: err.message, errors: err.details, requestId },
      { status: err.statusCode, headers: jsonHeaders(requestId) },
    )
  }
  const message = err instanceof Error ? err.message : String(err)
  console.error('[api/portal/admin/content/[id]]', message, { requestId, userId, id })
  return NextResponse.json(
    { message: 'Erro ao processar conteúdo.', requestId },
    { status: 500, headers: jsonHeaders(requestId) },
  )
}

export async function GET(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidContentId(id)) return invalidId(gate.requestId)

  auditLog({ endpoint: 'admin/content/[id]', action: 'read', userId: gate.user.id, requestId: gate.requestId, resource: id })

  try {
    const item = await getContentById(id)
    if (!item) {
      return NextResponse.json(
        { message: 'Conteúdo não encontrado.', requestId: gate.requestId },
        { status: 404, headers: jsonHeaders(gate.requestId) },
      )
    }
    return NextResponse.json(item, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    return storeError(err, gate.requestId, gate.user.id, id)
  }
}

export async function PUT(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidContentId(id)) return invalidId(gate.requestId)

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
    const updated = await updateContent(id, rawBody)
    auditLog({
      endpoint: 'admin/content/[id]',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: id,
      metadata: { status: updated.status },
    })
    return NextResponse.json(updated, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    return storeError(err, gate.requestId, gate.user.id, id)
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidContentId(id)) return invalidId(gate.requestId)

  try {
    await deleteContent(id)
    auditLog({ endpoint: 'admin/content/[id]', action: 'delete', userId: gate.user.id, requestId: gate.requestId, resource: id })
    return new NextResponse(null, { status: 204, headers: correlationHeaders(gate.requestId) })
  } catch (err) {
    return storeError(err, gate.requestId, gate.user.id, id)
  }
}
