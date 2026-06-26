import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { createAdminCatalogItem, getAdminCatalogList } from '@/lib/adminService'
import { ApiDocsStoreError } from '@/lib/apiDocsStore'
import { auditLog } from '@/lib/auditLog'
import { persistPublicationBlockIfQualityGate } from '@/lib/platformAudit/publicationBlock'
import { parseCatalogWriteBody } from '@/lib/catalogWriteBody'
import { checkBodySize, MAX_SPEC_BODY_BYTES } from '@/lib/httpGuards'
import { extractUpstreamStatus } from '@/lib/upstreamError'
import { jsonHeaders } from '@/lib/responseHeaders'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  auditLog({
    endpoint: 'admin/catalog',
    action: 'read',
    userId: gate.user.id,
    requestId: gate.requestId,
  })

  try {
    const list = await getAdminCatalogList()
    return NextResponse.json(list, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const upstreamStatus = extractUpstreamStatus(err)
    console.error('[api/portal/admin/catalog]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
      upstreamStatus,
    })
    const status = upstreamStatus !== undefined ? 502 : 500
    return NextResponse.json(
      { message: 'Catalogo admin indisponivel.', requestId: gate.requestId },
      { status, headers: jsonHeaders(gate.requestId) },
    )
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const sizeError = checkBodySize(request, gate.requestId, MAX_SPEC_BODY_BYTES)
  if (sizeError) return sizeError

  let rawBody: unknown
  try {
    rawBody = await parseCatalogWriteBody(request)
  } catch {
    return NextResponse.json(
      { message: 'Body invalido (JSON ou multipart).', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  try {
    const item = await createAdminCatalogItem(rawBody, gate.user.id)
    auditLog({
      endpoint: 'admin/catalog',
      action: 'create',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: item.id,
      metadata: { isPublished: item.isPublished },
    })
    return NextResponse.json(item, {
      status: 201,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    if (err instanceof ApiDocsStoreError) {
      if (err.statusCode === 422) {
        // CAT-QGATE-RECORD-BLOCK: trilha de bloqueio de publicação/validação.
        auditLog({
          endpoint: 'admin/catalog',
          action: 'create',
          userId: gate.user.id,
          requestId: gate.requestId,
          metadata: { blocked: 'validation_or_quality_gate' },
        })
        const body = (rawBody ?? {}) as Record<string, unknown>
        // Persiste alerta durável de bloqueio de publicação por quality gate.
        await persistPublicationBlockIfQualityGate(err, {
          subjectId: String(body.slug ?? ''),
          title: String(body.title ?? ''),
        })
      }
      return NextResponse.json(
        { message: err.message, errors: err.details, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/catalog] POST', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Erro ao salvar API Doc.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
