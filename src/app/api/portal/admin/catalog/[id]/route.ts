import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import { getAdminCatalogItem, updateAdminCatalogItem } from '@/lib/adminService'
import { ApiDocsStoreError } from '@/lib/apiDocsStore'
import { auditLog } from '@/lib/auditLog'
import { persistPublicationBlockIfQualityGate } from '@/lib/platformAudit/publicationBlock'
import { parseCatalogWriteBody } from '@/lib/catalogWriteBody'
import { checkBodySize, MAX_SPEC_BODY_BYTES } from '@/lib/httpGuards'
import { extractUpstreamStatus } from '@/lib/upstreamError'
import { isValidNid } from '@/lib/validators'
import { jsonHeaders } from '@/lib/responseHeaders'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidNid(id)) {
    return NextResponse.json(
      { message: 'ID invalido.', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  auditLog({
    endpoint: 'admin/catalog/[id]',
    action: 'read',
    userId: gate.user.id,
    requestId: gate.requestId,
    resource: id,
  })

  try {
    const item = await getAdminCatalogItem(id)
    if (!item) {
      return NextResponse.json(
        { message: 'API Doc nao encontrado.', requestId: gate.requestId },
        { status: 404, headers: jsonHeaders(gate.requestId) },
      )
    }
    return NextResponse.json(item, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const upstreamStatus = extractUpstreamStatus(err)
    console.error('[api/portal/admin/catalog/[id]]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
      id,
      upstreamStatus,
    })
    const status = upstreamStatus !== undefined ? 502 : 500
    return NextResponse.json(
      { message: 'Catalogo admin indisponivel.', requestId: gate.requestId },
      { status, headers: jsonHeaders(gate.requestId) },
    )
  }
}

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response
  const { id } = await context.params
  if (!isValidNid(id)) {
    return NextResponse.json(
      { message: 'ID invalido.', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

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
    const item = await updateAdminCatalogItem(id, rawBody, gate.user.id)
    auditLog({
      endpoint: 'admin/catalog/[id]',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      resource: id,
      metadata: { isPublished: item.isPublished, version: item.version },
    })
    return NextResponse.json(item, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    if (err instanceof ApiDocsStoreError) {
      if (err.statusCode === 422) {
        auditLog({
          endpoint: 'admin/catalog/[id]',
          action: 'update',
          userId: gate.user.id,
          requestId: gate.requestId,
          resource: id,
          metadata: { blocked: 'validation_or_quality_gate' },
        })
        const body = (rawBody ?? {}) as Record<string, unknown>
        await persistPublicationBlockIfQualityGate(err, {
          subjectId: id,
          title: String(body.title ?? ''),
        })
      }
      return NextResponse.json(
        { message: err.message, errors: err.details, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/catalog/[id]] POST', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
      id,
    })
    return NextResponse.json(
      { message: 'Erro ao salvar API Doc.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
