import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import {
  AppsServiceError,
  deleteAppForUser,
  getAppForUser,
  updateAppBodySchema,
  updateAppForUser,
} from '@/lib/appsService'
import { checkBodySize } from '@/lib/httpGuards'
import { extractUpstreamStatus } from '@/lib/upstreamError'
import { isValidAppPath } from '@/lib/validators'
import { correlationHeaders, jsonHeaders } from '@/lib/responseHeaders'

// Wave 6 (GET) + Wave 7.1 (PUT update + DELETE).
// CSRF validado em `src/proxy.ts` para PUT/DELETE.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ app: string }> }

function logUpstream(handler: string, err: unknown, ctx: Record<string, unknown>): void {
  const message = err instanceof Error ? err.message : String(err)
  console.error(`[api/portal/apps/[app]] ${handler}`, message, {
    ...ctx,
    upstreamStatus: extractUpstreamStatus(err),
  })
}

function zodIssuesToDetails(error: z.ZodError): Record<string, string> {
  const details: Record<string, string> = {}
  for (const issue of error.issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : '_form'
    const prev = details[field]
    const next = issue.message.slice(0, 200)
    details[field] = prev ? `${prev}; ${next}`.slice(0, 200) : next
  }
  return details
}

export async function GET(request: Request, context: RouteContext): Promise<NextResponse> {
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

  try {
    const result = await getAppForUser(user, app)
    return NextResponse.json(result, {
      status: 200,
      headers: jsonHeaders(requestId),
    })
  } catch (err) {
    logUpstream('GET', err, { requestId, userId: user.id, app })
    const upstreamStatus = extractUpstreamStatus(err)
    const statusCode = upstreamStatus === 404 ? 404 : 502
    return NextResponse.json(
      {
        message:
          statusCode === 404
            ? 'App nao encontrado para este developer.'
            : 'Erro ao carregar detalhe do app.',
      },
      { status: statusCode, headers: jsonHeaders(requestId) },
    )
  }
}

export async function PUT(request: Request, context: RouteContext): Promise<NextResponse> {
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

  const sizeError = checkBodySize(request)
  if (sizeError) return sizeError

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { message: 'Body JSON invalido.' },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }
  // RT-03 fix (review 2026-06-16): 422 (não 400) p/ semantic validation —
  // alinhamento com adminService.
  const parsed = updateAppBodySchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { message: 'Body invalido.', errors: zodIssuesToDetails(parsed.error) },
      { status: 422, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const updated = await updateAppForUser(user, app, parsed.data)
    return NextResponse.json(updated, {
      status: 200,
      headers: jsonHeaders(requestId),
    })
  } catch (err) {
    if (err instanceof AppsServiceError) {
      return NextResponse.json(
        { message: err.message, errors: err.details },
        { status: err.statusCode, headers: jsonHeaders(requestId) },
      )
    }
    logUpstream('PUT', err, { requestId, userId: user.id, app })
    const upstreamStatus = extractUpstreamStatus(err)
    const statusCode = upstreamStatus === 404 ? 404 : 502
    return NextResponse.json(
      {
        message:
          statusCode === 404
            ? 'App nao encontrado para atualizar.'
            : 'Erro ao atualizar o app.',
      },
      { status: statusCode, headers: jsonHeaders(requestId) },
    )
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<NextResponse> {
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

  try {
    await deleteAppForUser(user, app)
    // RT-08 fix (review 2026-06-16): 204 sem body precisa ter x-request-id em
    // headers p/ correlação Cloud Logging — Cache-Control não se aplica a 204.
    return new NextResponse(null, {
      status: 204,
      headers: correlationHeaders(requestId),
    })
  } catch (err) {
    logUpstream('DELETE', err, { requestId, userId: user.id, app })
    const upstreamStatus = extractUpstreamStatus(err)
    const statusCode = upstreamStatus === 404 ? 404 : 502
    return NextResponse.json(
      {
        message:
          statusCode === 404
            ? 'App nao encontrado para remover.'
            : 'Erro ao remover o app.',
      },
      { status: statusCode, headers: jsonHeaders(requestId) },
    )
  }
}
