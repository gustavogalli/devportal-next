import type { NextResponse } from 'next/server'
import { usersStore } from '@/lib/usersStore'
import { resolveAccountForLogin } from '@/lib/userService'
import { getTokenStore, issueToken } from '@/lib/tokens'
import { getMailer } from '@/lib/mailer'
import { getEnv } from '@/lib/env'
import { authJsonResponse, errorResponse } from '@/lib/auth/portalResponse'
import { checkBodySize } from '@/lib/httpGuards'
import { auditLog } from '@/lib/auditLog'
import { truncateForLog } from '@/lib/logRedact'
import { passwordResetTemplate } from '@/lib/auth/emailTemplates'
import { decodePayload } from '@/lib/auth/payloadDecode'
import { rateLimiter } from '@/lib/rateLimit'
import { getClientIp } from '@/lib/clientIp'

// POST /api/auth/password-reset — solicitação de recuperação de senha.
//
// Aceita `identifier` (email OU nome de usuário); `email` é alias para
// compatibilidade. Defesa anti-enumeração: identificador desconhecido NÃO é
// distinguido de um conhecido — resposta 200 com a mesma mensagem. Só contas
// ativas recebem o email de redefinição (contas bloqueadas/pendentes não).
// Rate-limit por IP e por conta (429). Cache não-armazenável + cookie XSRF
// emitidos pelo builder de resposta de auth.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const RESET_TTL_MS = 60 * 60 * 1000 // 1h — OWASP

// Limites de flood (janelas em ms). IP: alto (compartilhado por NAT); conta:
// baixo. Solicitação de recuperação reusa o mesmo perfil de flood do login.
const RESET_IP_LIMIT = 50
const RESET_IP_WINDOW_MS = 60 * 60 * 1000 // 1h
const RESET_ACCOUNT_LIMIT = 5
const RESET_ACCOUNT_WINDOW_MS = 6 * 60 * 60 * 1000 // 6h
const EVENT_RESET_IP = 'password_request_ip'
const EVENT_RESET_ACCOUNT = 'password_request_user'

// Mensagem genérica e invariante (não reflete o input do usuário): reforça a
// defesa anti-enumeração (idêntica para qualquer identificador) e evita ecoar
// conteúdo controlado pelo caller na resposta.
const SUCCESS_MSG =
  'Se o email ou usuario informado corresponder a uma conta valida, enviaremos as instrucoes de redefinicao.'

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

  const sizeError = checkBodySize(request, requestId)
  if (sizeError) return sizeError

  // Decodificação tolerante (form ou JSON): corpo ausente/inválido vira `{}` →
  // identifier vazio → 422. Aceita `identifier` ou o alias `email`.
  const body = await decodePayload(request)
  const identifier = String(body.identifier ?? body.email ?? '')
    .trim()
    .slice(0, 255)

  if (identifier === '') {
    return errorResponse(
      'Informe email ou usuario para recuperar o acesso.',
      { identifier: 'Informe email ou usuario.' },
      422,
      { requestId, request },
    )
  }

  // Rate-limit por IP — checado e registrado em toda solicitação (antes de
  // resolver a conta, para não vazar tempo de existência).
  const ip = getClientIp(request)
  if (!rateLimiter.isAllowed(EVENT_RESET_IP, RESET_IP_LIMIT, RESET_IP_WINDOW_MS, ip)) {
    return errorResponse(
      'Muitas solicitacoes de recuperacao a partir deste IP. Tente novamente mais tarde.',
      {},
      429,
      { requestId, request },
    )
  }
  rateLimiter.register(EVENT_RESET_IP, RESET_IP_WINDOW_MS, ip)

  // Enumeration defense: erros de DB são engolidos (não expostos ao caller).
  const user = await resolveAccountForLogin(identifier, usersStore).catch(() => null)

  // Rate-limit por conta: só para conta ativa. Quando excede, NÃO retornamos
  // 429 (isso revelaria a existência da conta — só contas ativas chegam aqui);
  // em vez disso, silenciosamente não enviamos o email e devolvemos o mesmo 200
  // genérico. Protege a caixa do alvo sem abrir oráculo de enumeração.
  const accountAllowed =
    !!user &&
    user.status === 'active' &&
    rateLimiter.isAllowed(
      EVENT_RESET_ACCOUNT,
      RESET_ACCOUNT_LIMIT,
      RESET_ACCOUNT_WINDOW_MS,
      user.id,
    )

  if (user && user.status === 'active' && accountAllowed) {
    rateLimiter.register(EVENT_RESET_ACCOUNT, RESET_ACCOUNT_WINDOW_MS, user.id)

    try {
      const env = getEnv()
      const baseUrl = env.NEXTAUTH_URL ?? 'http://localhost:3000'

      const issued = await issueToken(
        {
          userId: user.id,
          purpose: 'password_reset',
          ttlMs: RESET_TTL_MS,
          now: new Date(),
        },
        getTokenStore(),
      )

      const resetUrl = `${baseUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(issued.rawToken)}`
      const tpl = passwordResetTemplate({ firstName: user.firstName ?? null, resetUrl })

      await getMailer()
        .send({ to: user.email, subject: tpl.subject, html: tpl.html, text: tpl.text })
        .catch((err: unknown) => {
          // Fail-soft: falha de email NÃO bloqueia a response nem revela ao caller.
          auditLog({
            endpoint: 'auth/password-reset',
            action: 'execute',
            userId: user.id,
            requestId,
            metadata: {
              outcome: 'mailer_failure',
              emailTruncated: truncateForLog(user.email, 4),
              error: (err instanceof Error ? err.message : String(err)).slice(0, 200),
            },
          })
        })

      auditLog({
        endpoint: 'auth/password-reset',
        action: 'create',
        userId: user.id,
        requestId,
        metadata: { emailTruncated: truncateForLog(user.email, 4) },
      })
    } catch (err) {
      // Não expõe detalhes de falha interna ao caller (enumeration defense).
      console.error(
        '[api/auth/password-reset]',
        err instanceof Error ? err.message : String(err),
        { requestId },
      )
    }
  } else {
    const outcome = !user
      ? 'identifier_not_found'
      : user.status !== 'active'
        ? 'account_not_active'
        : 'account_rate_limited'
    auditLog({
      endpoint: 'auth/password-reset',
      action: 'execute',
      userId: user?.id ?? 'unknown',
      requestId,
      metadata: { outcome, identifierTruncated: truncateForLog(identifier, 4) },
    })
  }

  return authJsonResponse({ message: SUCCESS_MSG }, {
    status: 200,
    requestId,
    request,
  })
}
