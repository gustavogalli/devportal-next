import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { AppsServiceError, revokeCredentialForUserApp } from '@/lib/appsService'
import { checkBodySize } from '@/lib/httpGuards'
import { extractUpstreamStatus } from '@/lib/upstreamError'
import { truncateForLog } from '@/lib/logRedact'
import { isValidAppPath, isValidConsumerKey } from '@/lib/validators'
import { jsonHeaders, jsonHeadersWithXsrf } from '@/lib/responseHeaders'

// Phase 2 Wave 7.2 — port de `ReactPortalController::revokeCredential`.
// Path: POST /api/portal/apps/[app]/credentials/[key]/revoke
// CSRF protegido em src/proxy.ts (Origin === Host).
// Sem body (action via path segment "revoke").

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ app: string; key: string }> }

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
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
  const sizeError = checkBodySize(request)
  if (sizeError) return sizeError

  try {
    const cred = await revokeCredentialForUserApp(user, app, key)
    return NextResponse.json(cred, {
      status: 200,
      headers: jsonHeadersWithXsrf(requestId, request),
    })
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
    console.error('[api/portal/apps/[app]/credentials/[key]/revoke]', message, {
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
            : 'Erro ao revogar credencial.',
      },
      { status: statusCode, headers: jsonHeaders(requestId) },
    )
  }
}
