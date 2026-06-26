import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'
import { isValidContentId } from '@/lib/validators'
import { ContentStoreError, revertContentToRevision } from '@/lib/content/store'

// Bloco 1 (workflow/moderação) — reverter um item de conteúdo para uma revisão
// anterior. POST com body `{ revisionId }`. Restaura o texto/slug da revisão
// como RASCUNHO (não republica); grava uma nova revisão "Revertido para #N".

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidContentId(id)) {
    return NextResponse.json(
      { message: 'ID inválido.', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  const sizeError = checkBodySize(request, gate.requestId)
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

  const revisionId = (rawBody as { revisionId?: unknown })?.revisionId
  if (typeof revisionId !== 'string' || !isValidContentId(revisionId)) {
    return NextResponse.json(
      { message: 'revisionId inválido.', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  try {
    const item = await revertContentToRevision(id, revisionId, gate.user.id)
    auditLog({
      endpoint: 'admin/content/[id]/revert',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: id,
      metadata: { revisionId },
    })
    return NextResponse.json(item, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    if (err instanceof ContentStoreError) {
      return NextResponse.json(
        { message: err.message, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/content/[id]/revert]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
      id,
    })
    return NextResponse.json(
      { message: 'Erro ao reverter conteúdo.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
