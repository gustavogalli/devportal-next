import { auditLog } from '../auditLog'
import type { Mailer } from '../mailer'
import { truncateForLog } from '../logRedact'
import { issueToken, type TokenStore } from '../tokens'
import {
  createUser,
  type AuthenticatedUser,
  type RegisterInput,
} from '../userService'
import type { UserStore } from '../userStoreTypes'
import { verifyEmailTemplate } from './emailTemplates'

// Phase 5 Wave 11.1.1 — registerService.
//
// Orquestra o flow Drupal admin-approval portado:
// 1. createUser (status=pending, emailVerified=null)
// 2. issueToken (purpose=email_verify, TTL 1h)
// 3. mailer.send (verify link)
// 4. auditLog
//
// Falha do mailer NÃO faz rollback do user — mantém user pending + token
// criado, retorna result com `mailQueued=false`. Owner pode reenviar do
// admin UI (Sub-task 4). Garantia: email injection (CRLF) já bloqueada
// pelo mailer.

export const VERIFY_TOKEN_TTL_MS = 60 * 60 * 1000 // 1h — OWASP

export type RegisterServiceDeps = {
  userStore: UserStore
  tokenStore: TokenStore
  mailer: Mailer
  /** Origin do portal (ex: https://portal-desenvolvedor-01-hml.dasa.com.br). Usado para montar verify URL. */
  baseUrl: string
  /** Server time — injetado para testes determinísticos. Default Date.now(). */
  now?: () => Date
}

export type RegisterServiceResult = {
  user: AuthenticatedUser
  /** true = email entregue ao SMTP; false = mailer falhou (admin pode reenviar). */
  mailQueued: boolean
  /** Para audit log + e2e tests. Em prod NÃO logar. */
  tokenIdForAudit: string
}

export async function registerNewUser(
  input: RegisterInput,
  deps: RegisterServiceDeps,
  requestId: string,
): Promise<RegisterServiceResult> {
  const now = (deps.now ?? (() => new Date()))()

  // 1) Criar user pending+emailVerified=null
  const user = await createUser(input, { store: deps.userStore })

  // 2) Issue token email_verify
  const issued = await issueToken(
    {
      userId: user.id,
      purpose: 'email_verify',
      ttlMs: VERIFY_TOKEN_TTL_MS,
      now,
    },
    deps.tokenStore,
  )

  // 3) Send email — falha não rollback do user (Drupal-style)
  const verifyUrl = `${deps.baseUrl.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(issued.rawToken)}`
  const tpl = verifyEmailTemplate({
    firstName: user.firstName,
    verifyUrl,
  })

  let mailQueued = false
  try {
    await deps.mailer.send({
      to: user.email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
    })
    mailQueued = true
  } catch (err) {
    // Audit fail-soft — admin pode reenviar via /admin/users.
    const message = err instanceof Error ? err.message : String(err)
    auditLog({
      endpoint: 'auth/register',
      action: 'execute',
      userId: user.id,
      requestId,
      metadata: {
        outcome: 'mailer_failure',
        emailTruncated: truncateForLog(user.email, 4),
        error: message.slice(0, 200),
      },
    })
  }

  // 4) Audit
  auditLog({
    endpoint: 'auth/register',
    action: 'create',
    userId: user.id,
    requestId,
    metadata: {
      status: user.status,
      emailTruncated: truncateForLog(user.email, 4),
      mailQueued,
    },
  })

  return { user, mailQueued, tokenIdForAudit: issued.tokenId }
}
