import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'
import { isValidContentId } from '@/lib/validators'
import { TaxonomyStoreError, createTaxonomyTerm, listTaxonomyTerms } from '@/lib/taxonomy/store'

// Bloco 2 (taxonomia) — coleção de termos. GET lista (filtro opcional
// ?vocabulary=<id>); POST cria.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const vocabularyId = new URL(request.url).searchParams.get('vocabulary')
  if (vocabularyId !== null && !isValidContentId(vocabularyId)) {
    return NextResponse.json(
      { message: 'Vocabulário inválido.', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  auditLog({ endpoint: 'admin/taxonomy/terms', action: 'read', userId: gate.user.id, requestId: gate.requestId })
  try {
    const terms = await listTaxonomyTerms(vocabularyId ?? undefined)
    return NextResponse.json({ terms }, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/taxonomy/terms]', message, { requestId: gate.requestId })
    return NextResponse.json(
      { message: 'Taxonomia indisponível.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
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
    const created = await createTaxonomyTerm(rawBody)
    auditLog({
      endpoint: 'admin/taxonomy/terms',
      action: 'create',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: created.id,
      metadata: { vocabularyId: created.vocabularyId },
    })
    return NextResponse.json(created, { status: 201, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    if (err instanceof TaxonomyStoreError) {
      return NextResponse.json(
        { message: err.message, errors: err.details, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/taxonomy/terms] POST', message, { requestId: gate.requestId })
    return NextResponse.json(
      { message: 'Erro ao salvar termo.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
