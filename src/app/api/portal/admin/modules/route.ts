import { NextResponse } from 'next/server'
import { adminGate } from '@/lib/adminGuard'
import {
  AdminSettingsStoreError,
  loadAccountApprovalSettings,
  saveAccountApprovalSettings,
  type AccountApprovalSettings,
} from '@/lib/adminSettingsStore'
import { auditLog } from '@/lib/auditLog'
import { checkBodySize } from '@/lib/httpGuards'
import { jsonHeaders } from '@/lib/responseHeaders'

// Tela de admin — account-settings de aprovação (registrationMode/verifyMail/
// notifyRegisterAdminCreated). A gestão de módulos do Drupal é intencionalmente
// out-of-scope no BFF Node (não há sistema de módulos). SMTP fica em env.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MODULES_NOTE =
  'Gestão de módulos é específica do Drupal e está fora de escopo no BFF Node; o portal Node expõe apenas os account-settings de aprovação.'

function modulesPayload(accountSettings: AccountApprovalSettings) {
  return {
    message: '',
    activeLoginMode: 'drupal_email' as const,
    accountSettings,
    modules: {
      note: MODULES_NOTE,
      available: [] as string[],
      enabled: [] as string[],
    },
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  auditLog({
    endpoint: 'admin/modules',
    action: 'read',
    userId: gate.user.id,
    requestId: gate.requestId,
  })

  try {
    const accountSettings = await loadAccountApprovalSettings()
    return NextResponse.json(modulesPayload(accountSettings), {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/modules]', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Configuracoes de admin indisponiveis.', requestId: gate.requestId },
      { status: 502, headers: jsonHeaders(gate.requestId) },
    )
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const gate = await adminGate(request)
  if (!gate.ok) return gate.response

  const sizeError = checkBodySize(request, gate.requestId)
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

  // Aceita o body inteiro OU envelopado em { accountSettings: ... }.
  const candidate =
    typeof rawBody === 'object' && rawBody !== null && 'accountSettings' in rawBody
      ? (rawBody as { accountSettings: unknown }).accountSettings
      : rawBody

  try {
    const accountSettings = await saveAccountApprovalSettings(candidate, gate.user.id)
    auditLog({
      endpoint: 'admin/modules',
      action: 'update',
      userId: gate.user.id,
      requestId: gate.requestId,
      metadata: { registrationMode: accountSettings.registrationMode },
    })
    return NextResponse.json(modulesPayload(accountSettings), {
      status: 200,
      headers: jsonHeaders(gate.requestId),
    })
  } catch (err) {
    if (err instanceof AdminSettingsStoreError) {
      return NextResponse.json(
        { message: err.message, errors: err.details, requestId: gate.requestId },
        { status: err.statusCode, headers: jsonHeaders(gate.requestId) },
      )
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/admin/modules] POST', message, {
      requestId: gate.requestId,
      userId: gate.user.id,
    })
    return NextResponse.json(
      { message: 'Erro ao salvar configuracoes.', requestId: gate.requestId },
      { status: 500, headers: jsonHeaders(gate.requestId) },
    )
  }
}
