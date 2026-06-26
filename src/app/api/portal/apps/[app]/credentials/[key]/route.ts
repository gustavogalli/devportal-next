import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { AppsServiceError, deleteCredentialForUserApp } from '@/lib/appsService'
import { extractUpstreamStatus } from '@/lib/upstreamError'
import { truncateForLog } from '@/lib/logRedact'
import { isValidAppPath, isValidConsumerKey } from '@/lib/validators'
import { correlationHeaders, jsonHeaders } from '@/lib/responseHeaders'

// Phase 2 Wave 7.2 — port de `ReactPortalController::deleteCredential`.
// Path: DELETE /api/portal/apps/[app]/credentials/[key]
// CSRF protegido em src/proxy.ts.
//
// Operação DESTRUTIVA — credential perdida (não recuperável). UX cliente
// deve confirmar antes (modal). Server retorna 204 quando done.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ app: string; key: string }> }

export async function DELETE(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return NextResponse.json(
      { message: 'Autenticacao obrigatoria.' },
      { status: 401, headers: jsonHeaders(requestId) },
    )
  }
  const { app, key } = await context.params
  if (!isValidAppPath(app)) {
    return NextResponse.json(
      { message: 'Identificador de app invalido.' },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }
  if (!isValidConsumerKey(key)) {
    return NextResponse.json(
      { message: 'Consumer key invalido.' },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }

  try {
    await deleteCredentialForUserApp(user, app, key)
    return new NextResponse(null, { status: 204, headers: correlationHeaders(requestId) })
  } catch (err) {
    // Guard de posse/early-404 (CRED-HAS-CHECK / APPS-OWNERSHIP-GUARD).
    if (err instanceof AppsServiceError) {
      return NextResponse.json(
        { message: err.message, errors: err.details },
        { status: err.statusCode, headers: jsonHeaders(requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    const upstreamStatus = extractUpstreamStatus(err)
    console.error('[api/portal/apps/[app]/credentials/[key]] DELETE', message, {
      requestId,
      userId: user.id,
      app,
      key: truncateForLog(key),
      upstreamStatus,
    })
    const statusCode = upstreamStatus === 404 ? 404 : 502
    return NextResponse.json(
      {
        message:
          statusCode === 404
            ? 'Credencial nao encontrada.'
            : 'Erro ao remover credencial.',
      },
      { status: statusCode, headers: jsonHeaders(requestId) },
    )
  }
}
