import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { correlationHeaders, jsonHeaders } from '@/lib/responseHeaders'
import { isValidContentId } from '@/lib/validators'
import {
  TaxonomyStoreError,
  deleteTaxonomyVocabulary,
  updateTaxonomyVocabulary,
} from '@/lib/taxonomy/store'

// Bloco 2 (taxonomia) — vocabulário individual. PUT edita; DELETE remove (cascata
// nos termos). IDs validados por isValidContentId (casa varchar(64)).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

function invalidId(requestId: string): NextResponse {
  return NextResponse.json(
    { message: 'ID inválido.', requestId },
    { status: 400, headers: jsonHeaders(requestId) },
  )
}

function storeError(err: unknown, requestId: string): NextResponse {
  if (err instanceof TaxonomyStoreError) {
    return NextResponse.json(
      { message: err.message, errors: err.details, requestId },
      { status: err.statusCode, headers: jsonHeaders(requestId) },
    )
  }
  const message = err instanceof Error ? err.message : String(err)
  console.error('[api/portal/admin/taxonomy/vocabularies/[id]]', message, { requestId })
  return NextResponse.json(
    { message: 'Erro ao processar vocabulário.', requestId },
    { status: 500, headers: jsonHeaders(requestId) },
  )
}

export async function PUT(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidContentId(id)) return invalidId(gate.requestId)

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

  try {
    const updated = await updateTaxonomyVocabulary(id, rawBody)
    auditLog({ endpoint: 'admin/taxonomy/vocabularies/[id]', action: 'update', userId: gate.user.id, requestId: gate.requestId, resource: id })
    return NextResponse.json(updated, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    return storeError(err, gate.requestId)
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidContentId(id)) return invalidId(gate.requestId)

  try {
    await deleteTaxonomyVocabulary(id)
    auditLog({ endpoint: 'admin/taxonomy/vocabularies/[id]', action: 'delete', userId: gate.user.id, requestId: gate.requestId, resource: id })
    return new NextResponse(null, { status: 204, headers: correlationHeaders(gate.requestId) })
  } catch (err) {
    return storeError(err, gate.requestId)
  }
}
