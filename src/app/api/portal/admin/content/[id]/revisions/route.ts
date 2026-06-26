import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { jsonHeaders } from '@/lib/responseHeaders'
import { isValidContentId } from '@/lib/validators'
import {
  ContentStoreError,
  getContentById,
  listContentRevisions,
  toContentRevisionSummary,
} from '@/lib/content/store'

// Bloco 1 (workflow/moderação) — histórico de revisões de um item de conteúdo.
// GET lista as revisões (snapshot por edição), sem o corpo Markdown completo.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidContentId(id)) {
    return NextResponse.json(
      { message: 'ID inválido.', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  auditLog({
    endpoint: 'admin/content/[id]/revisions',
    action: 'read',
    userId: gate.user.id,
    requestId: gate.requestId,
    resource: id,
  })

  try {
    const item = await getContentById(id)
    if (!item) {
      return NextResponse.json(
        { message: 'Conteúdo não encontrado.', requestId: gate.requestId },
        { status: 404, headers: jsonHeaders(gate.requestId) },
      )
    }
    const revisions = (await listContentRevisions(id)).map(toContentRevisionSummary)
    return NextResponse.json({ revisions }, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    if (err instanceof ContentStoreError) {
      return NextResponse.json(
        { message: err.message, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/content/[id]/revisions]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
      id,
    })
    return NextResponse.json(
      { message: 'Erro ao carregar revisões.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
