import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { listSelfServiceProducts } from '@/lib/productsService'
import { jsonHeaders } from '@/lib/responseHeaders'

// Phase 2 Wave 1 — port de `ReactPortalController::products` (PHP linha 801)
// para Next.js Route Handler.
//
// Contrato preservado vs PHP:
//   GET /api/portal/products
//   - Sem auth → 401 { message: 'Autenticacao obrigatoria.' }
//   - Com auth → 200 { items: Product[], accessPolicy: AccessPolicy }
//   - Apigee falha → 502 { message: ... }
//
// Path mudou de `/api/react-portal/products` (Drupal) → `/api/portal/products`
// (greenfield). O `react-` prefix era legacy do Drupal (distinguia rotas React
// vs outras). Em Phase 3, o UI consome este caminho novo.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  // BUG #5 review: propagar X-Request-ID (injetado pelo proxy) p/ correlation
  // ID em logs estruturados — sem isso ops não consegue rastrear cadeia req.
  // RT-04/05 fix (review 2026-06-16): fallback UUID + echo em TODAS as
  // responses (success/error/401) via jsonHeaders helper.
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return NextResponse.json(
      { message: 'Autenticacao obrigatoria.' },
      { status: 401, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const response = await listSelfServiceProducts(user)
    return NextResponse.json(response, {
      status: 200,
      headers: jsonHeaders(requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/products]', message, {
      requestId,
      userId: user.id,
    })
    return NextResponse.json(
      { message: 'Products indisponiveis.' },
      { status: 502, headers: jsonHeaders(requestId) },
    )
  }
}
