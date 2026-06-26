import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import {
  AppsServiceError,
  createAppBodySchema,
  createAppForUser,
  listAppsForUser,
} from '@/lib/appsService'
import { checkBodySize } from '@/lib/httpGuards'
import { extractUpstreamStatus } from '@/lib/upstreamError'
import { jsonHeaders, jsonHeadersWithXsrf } from '@/lib/responseHeaders'

// RT-09 fix (review 2026-06-16): truncate Zod issue messages defensively
// para evitar CWE-209 (echo de input em error response). Mesmo pattern do
// adminService.ts.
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

// Phase 2 Wave 5 (GET list) + Wave 7.1 (POST create) — paridade com
// `ReactPortalController::apps` (GET, linha 818) + `createApp` (POST, linha 870).
// CSRF é validado em `src/proxy.ts` (Wave 6.1) — Origin === Host.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return NextResponse.json(
      { message: 'Autenticacao obrigatoria.' },
      { status: 401, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const response = await listAppsForUser(user)
    return NextResponse.json(response, {
      status: 200,
      headers: jsonHeadersWithXsrf(requestId, request),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const upstreamStatus = extractUpstreamStatus(err)
    console.error('[api/portal/apps] GET', message, {
      requestId,
      userId: user.id,
      upstreamStatus,
    })
    const statusCode = upstreamStatus === 404 ? 404 : 502
    return NextResponse.json(
      {
        message:
          statusCode === 404
            ? 'Developer ainda nao registrado no Apigee.'
            : 'Entre no portal para carregar suas aplicacoes.',
      },
      { status: statusCode, headers: jsonHeaders(requestId) },
    )
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return NextResponse.json(
      { message: 'Autenticacao obrigatoria.' },
      { status: 401, headers: jsonHeaders(requestId) },
    )
  }

  // Wave 7.1.1 — body size cap antes de json() pra evitar DoS por inflation.
  const sizeError = checkBodySize(request)
  if (sizeError) return sizeError

  // Parse body (defensivo — JSON.parse pode lançar)
  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { message: 'Body JSON invalido.' },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }

  // Validation Zod (DRR-012 HTTPS + name + apiProducts)
  // RT-03 fix (review 2026-06-16): 422 (não 400) p/ semantic validation —
  // alinhamento com adminService que já usa 422. 400 fica reservado para
  // malformed JSON / param invalido (sintaxe).
  const parsed = createAppBodySchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { message: 'Body invalido.', errors: zodIssuesToDetails(parsed.error) },
      { status: 422, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const created = await createAppForUser(user, parsed.data)
    return NextResponse.json(created, {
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
    console.error('[api/portal/apps] POST', message, {
      requestId,
      userId: user.id,
      upstreamStatus,
    })
    // 409: Apigee retorna 409 se nome de app já existe pro developer.
    const status = upstreamStatus === 409 ? 409 : 502
    return NextResponse.json(
      {
        message:
          status === 409
            ? 'Já existe um app com esse nome.'
            : 'Erro ao criar a aplicacao.',
      },
      { status, headers: jsonHeaders(requestId) },
    )
  }
}
