import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'
import {
  TaxonomyStoreError,
  createTaxonomyVocabulary,
  listTaxonomyVocabularies,
} from '@/lib/taxonomy/store'

// Bloco 2 (taxonomia) — coleção de vocabulários. GET lista; POST cria.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  auditLog({ endpoint: 'admin/taxonomy/vocabularies', action: 'read', userId: gate.user.id, requestId: gate.requestId })
  try {
    const vocabularies = await listTaxonomyVocabularies()
    return NextResponse.json({ vocabularies }, { status: 200, headers: jsonHeaders(gate.requestId) })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/taxonomy/vocabularies]', message, { requestId: gate.requestId })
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
    const created = await createTaxonomyVocabulary(rawBody)
    auditLog({
      endpoint: 'admin/taxonomy/vocabularies',
      action: 'create',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: created.id,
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
    console.error('[api/portal/admin/taxonomy/vocabularies] POST', message, { requestId: gate.requestId })
    return NextResponse.json(
      { message: 'Erro ao salvar vocabulário.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
