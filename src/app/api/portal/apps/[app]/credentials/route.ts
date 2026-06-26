import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import {
  AppsServiceError,
  createCredentialForUserApp,
  listCredentialsForUserApp,
} from '@/lib/appsService'
import { checkBodySize } from '@/lib/httpGuards'
import { extractUpstreamStatus } from '@/lib/upstreamError'
import { isValidAppPath } from '@/lib/validators'
import { jsonHeaders, jsonHeadersWithXsrf } from '@/lib/responseHeaders'

// GET — listar credenciais (reusa `getDeveloperApp`; credenciais vêm embedded).
// POST — gerar credencial nova (Fase 4, gap nº1 — createCredential). A nova
// credencial herda os produtos da credencial preferida do app + support
// products + TTL de 90 dias; resposta = app inteiro recarregado.
// CSRF protegido em src/proxy.ts (Origin === Host).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ app: string }> }

export async function GET(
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
  const { app } = await context.params
  // RT-02 fix (review 2026-06-16): validar app param ANTES de chamar service.
  // Antes route extraía `app` sem regex check — sibling routes ([app]/route.ts,
  // [key]/route.ts) validam, esta não. Path injection possível em downstream.
  if (!isValidAppPath(app)) {
    return NextResponse.json(
      { message: 'Identificador de app invalido.' },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const result = await listCredentialsForUserApp(user, app)
    return NextResponse.json(result, {
      status: 200,
      headers: jsonHeadersWithXsrf(requestId, request),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const upstreamStatus = extractUpstreamStatus(err)
    console.error('[api/portal/apps/[app]/credentials]', message, {
      requestId,
      userId: user.id,
      app,
      upstreamStatus,
    })
    const statusCode = upstreamStatus === 404 ? 404 : 502
    return NextResponse.json(
      {
        message:
          statusCode === 404
            ? 'App nao encontrado para este developer.'
            : 'Erro ao carregar credenciais.',
      },
      { status: statusCode, headers: jsonHeaders(requestId) },
    )
  }
}

export async function POST(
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
  const { app } = await context.params
  if (!isValidAppPath(app)) {
    return NextResponse.json(
      { message: 'Identificador de app invalido.' },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }
  const sizeError = checkBodySize(request, requestId)
  if (sizeError) return sizeError

  try {
    const result = await createCredentialForUserApp(user, app)
    return NextResponse.json(result, {
      status: 201,
      headers: jsonHeadersWithXsrf(requestId, request),
    })
  } catch (err) {
    if (err instanceof AppsServiceError) {
      return NextResponse.json(
        { message: err.message, errors: err.details },
        { status: err.statusCode, headers: jsonHeaders(requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    const upstreamStatus = extractUpstreamStatus(err)
    console.error('[api/portal/apps/[app]/credentials] POST', message, {
      requestId,
      userId: user.id,
      app,
      upstreamStatus,
    })
    const statusCode = upstreamStatus === 404 ? 404 : 502
    return NextResponse.json(
      {
        message:
          statusCode === 404
            ? 'App nao encontrado para este developer.'
            : 'Erro ao gerar credencial.',
      },
      { status: statusCode, headers: jsonHeaders(requestId) },
    )
  }
}
