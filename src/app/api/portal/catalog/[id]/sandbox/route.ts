import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { AppsServiceError } from '@/lib/appsService'
import { runSandbox } from '@/lib/sandbox/sandboxService'
import { checkBodySize } from '@/lib/httpGuards'
import { isValidNid } from '@/lib/validators'
import { generateXsrfToken, sandboxHeaders, xsrfCookie } from '@/lib/responseHeaders'

// Rota do sandbox/try-it. Path: POST /api/portal/catalog/[id]/sandbox.
// CSRF garantido em proxy.ts (Origin === Host).
//
// Entrega: spec parsing + path template + SSRF allowlist (resolução DNS +
// pinning) + allowlist de headers + timeout + body cap + cookie XSRF.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return NextResponse.json(
      { message: 'Autenticacao obrigatoria.' },
      { status: 401, headers: sandboxHeaders(requestId) },
    )
  }
  const { id } = await context.params
  if (!isValidNid(id)) {
    return NextResponse.json(
      { message: 'ID invalido.' },
      { status: 400, headers: sandboxHeaders(requestId) },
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
      { status: 400, headers: sandboxHeaders(requestId) },
    )
  }

  try {
    // isHmlPortal — host do portal contém `-hml.`: habilita o fallback de
    // environment e o default DNS override em HML.
    const portalHost = (request.headers.get('host') ?? '').toLowerCase()
    const isHmlPortal = portalHost.includes('-hml.')
    const result = await runSandbox(user, id, rawBody, { isHmlPortal })
    // XSRF double-submit: emite/renova o cookie XSRF-TOKEN para o console
    // try-it ecoar em chamadas seguintes.
    const secure = new URL(request.url).protocol === 'https:'
    return NextResponse.json(result, {
      status: 200,
      headers: {
        ...sandboxHeaders(requestId),
        'Set-Cookie': xsrfCookie(generateXsrfToken(), secure),
      },
    })
  } catch (err) {
    if (err instanceof AppsServiceError) {
      return NextResponse.json(
        { message: err.message, errors: err.details },
        { status: err.statusCode, headers: sandboxHeaders(requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/catalog/[id]/sandbox]', message, {
      requestId,
      userId: user.id,
      id,
    })
    return NextResponse.json(
      { message: 'Sandbox indisponivel.' },
      { status: 502, headers: sandboxHeaders(requestId) },
    )
  }
}
