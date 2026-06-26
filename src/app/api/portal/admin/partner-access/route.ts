import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import {
  getAdminPartnerAccess,
  saveAdminPartnerAccessAction,
} from '@/lib/adminService'
import { AppsServiceError } from '@/lib/appsService'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'

// Phase 2 Wave 9 AD8 (GET) + Wave 10 AD9 (POST).
// Path: GET/POST /api/portal/admin/partner-access.
// CSRF protegido em src/proxy.ts (Origin === Host).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  auditLog({
    endpoint: 'admin/partner-access',
    action: 'read',
    userId: gate.user.id,
    requestId: gate.requestId,
  })

  try {
    const payload = await getAdminPartnerAccess()
    return NextResponse.json(payload, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/partner-access] GET', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Partner access indisponivel.', requestId: gate.requestId },
      { status: 502, headers: jsonHeaders(gate.requestId) },
    )
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const sizeError = checkBodySize(request)
  if (sizeError) return sizeError

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { message: 'Body JSON invalido.', requestId: gate.requestId },
      { status: 400, headers: jsonHeaders(gate.requestId) },
    )
  }

  try {
    const result = await saveAdminPartnerAccessAction(rawBody, gate.user.id)
    // Audit log SÓ após sucesso — não loga payloads inválidos
    // (poderiam vazar PII de tentativa de injeção).
    // W10 review HIGH-03 fix: defensive `?? {}` mesmo com Zod schema garantindo
    // object — protege contra regressão em mutation upstream (Phase 6 storage).
    auditLog({
      endpoint: 'admin/partner-access',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      metadata: {
        durability: result.durability,
        domainsCount: Object.keys(result.config.domains ?? {}).length,
        rolesCount: Object.keys(result.config.roles ?? {}).length,
      },
    })
    return NextResponse.json(result, {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    if (err instanceof AppsServiceError) {
      return NextResponse.json(
        {
          message: err.message,
          errors: err.details,
          requestId: gate.requestId,
        },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/partner-access] POST', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Erro ao salvar matriz partner-access.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
