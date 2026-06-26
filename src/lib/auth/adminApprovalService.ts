import { auditLog } from '../auditLog'
import { truncateForLog } from '../logRedact'
import type { Mailer } from '../mailer'
import { MailerError } from '../mailer'
import type { User, UserStore } from '../userStoreTypes'
import {
  adminNotifyNewUserTemplate,
  welcomeTemplate,
} from './emailTemplates'

// Phase 5 Wave 11.1.1 SubTask 4 — Admin approval flow.
//
// Adversarial review fixes 2026-06-16:
// F1: block rejeita user pending+emailVerified=null (bypass approval flow);
//     unblock aceita previousStatus param (default = pending se emailVerified=null,
//     active se emailVerified!=null).
// F2: tryTransitionStatus atomic — 2 admins approve simultâneos não duplicam.
// F3: strip CRLF/control chars do reason (CWE-117 log injection defense).
//
// Owner cravou: fluxo Drupal "admin approval required" portado para Node.
// Estado-máquina:
//   pending+emailVerified=null  → user verifica → markEmailVerified
//   pending+emailVerified=Date  → admin lista/aprova → status=active + welcome
//   active                       → user pode logar
//   blocked                      → user não loga
//
// Defesas:
// - Estado-máquina explícita
// - Mailer fail-soft (status muda mesmo se email falhar)
// - Audit log com adminId, action, userId, requestId
// - reason em block sanitizada (strip CR/LF/control) + truncada 200 chars
// - notifyAdmins per-admin com tolerância parcial (não-bloqueante) + dedupe

export class AdminApprovalError extends Error {
  override readonly name = 'AdminApprovalError'
  constructor(
    message: string,
    public readonly code:
      | 'NOT_FOUND'
      | 'INVALID_STATE'
      | 'EMAIL_NOT_VERIFIED',
  ) {
    super(message)
  }
}

const REASON_MAX_LENGTH = 200

/**
 * F3 review fix — Remove caracteres de controle (CR/LF/tab/null/etc.) que
 * permitiriam log injection ou JSON forge no Cloud Logging. Replace por
 * espaço para preservar legibilidade.
 */
function sanitizeReason(input: string): string {
  // Replace any ASCII control char (0x00-0x1F and 0x7F) por espaço.
  return input.replace(/[\x00-\x1F\x7F]/g, ' ').slice(0, REASON_MAX_LENGTH)
}

// ===========================================================================
// listPendingApprovalUsers
// ===========================================================================

export type ListPendingDeps = {
  userStore: UserStore
  limit?: number
}

export async function listPendingApprovalUsers(
  deps: ListPendingDeps,
): Promise<User[]> {
  return deps.userStore.listPendingApproval(deps.limit)
}

// ===========================================================================
// approveUser (F2 atomic)
// ===========================================================================

export type ApproveUserDeps = {
  userStore: UserStore
  mailer: Mailer
  baseUrl: string
  adminId: string
  requestId: string
}

export type ApproveUserResult = {
  user: User
  mailQueued: boolean
}

export async function approveUser(
  userId: string,
  deps: ApproveUserDeps,
): Promise<ApproveUserResult> {
  const user = await deps.userStore.findById(userId)
  if (!user) {
    throw new AdminApprovalError(`user ${userId} not found`, 'NOT_FOUND')
  }
  if (user.status !== 'pending') {
    throw new AdminApprovalError(
      `cannot approve user in status '${user.status}' (must be 'pending')`,
      'INVALID_STATE',
    )
  }
  if (user.emailVerified === null) {
    throw new AdminApprovalError(
      'user has not verified email yet — cannot approve',
      'EMAIL_NOT_VERIFIED',
    )
  }

  // F2 review fix — Atomic compare-and-swap. Garante que apenas 1 dos N admins
  // concorrentes consegue fazer a transição pending → active. Outros recebem
  // INVALID_STATE.
  const transitioned = await deps.userStore.tryTransitionStatus(
    userId,
    'pending',
    'active',
  )
  if (!transitioned) {
    throw new AdminApprovalError(
      'concurrent approval — user state changed between read and write',
      'INVALID_STATE',
    )
  }
  const updated = (await deps.userStore.findById(userId))!

  // Welcome email — fail-soft (não rollback do status)
  const loginUrl = `${deps.baseUrl.replace(/\/$/, '')}/signin`
  const tpl = welcomeTemplate({
    firstName: updated.firstName,
    loginUrl,
  })

  let mailQueued = false
  try {
    await deps.mailer.send({
      to: updated.email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
    })
    mailQueued = true
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    auditLog({
      endpoint: 'admin/users/approve',
      action: 'execute',
      userId: deps.adminId,
      requestId: deps.requestId,
      resource: truncateForLog(userId, 8),
      metadata: {
        outcome: 'mailer_failure',
        emailTruncated: truncateForLog(updated.email, 4),
        error: message.slice(0, 200),
      },
    })
  }

  auditLog({
    endpoint: 'admin/users/approve',
    action: 'update',
    userId: deps.adminId,
    requestId: deps.requestId,
    resource: truncateForLog(userId, 8),
    metadata: {
      targetEmail: truncateForLog(updated.email, 4),
      newStatus: 'active',
      mailQueued,
    },
  })

  return { user: updated, mailQueued }
}

// ===========================================================================
// blockUser (F1 rejeita pending+null + F3 strip reason)
// ===========================================================================

export type BlockUserDeps = {
  userStore: UserStore
  adminId: string
  requestId: string
  /** Motivo opcional do bloqueio — truncado a 200 chars + strip CR/LF. */
  reason?: string
}

export type BlockUserResult = {
  user: User
}

export async function blockUser(
  userId: string,
  deps: BlockUserDeps,
): Promise<BlockUserResult> {
  const user = await deps.userStore.findById(userId)
  if (!user) {
    throw new AdminApprovalError(`user ${userId} not found`, 'NOT_FOUND')
  }

  // F1 review fix — Rejeitar block de user pending+emailVerified=null.
  // Permitir esse path criaria bypass do approval flow: admin pode block
  // depois unblock, e user vira active sem ter verificado email.
  if (user.status === 'pending' && user.emailVerified === null) {
    throw new AdminApprovalError(
      'cannot block user who has not verified email yet — user has no usable state to come back to',
      'INVALID_STATE',
    )
  }

  await deps.userStore.updateStatus(userId, 'blocked')
  const updated = (await deps.userStore.findById(userId))!

  // F3 review fix — sanitize reason (strip CR/LF/control chars + truncate).
  const reasonSanitized = deps.reason ? sanitizeReason(deps.reason) : ''

  auditLog({
    endpoint: 'admin/users/block',
    action: 'update',
    userId: deps.adminId,
    requestId: deps.requestId,
    resource: truncateForLog(userId, 8),
    metadata: {
      targetEmail: truncateForLog(updated.email, 4),
      previousStatus: user.status,
      newStatus: 'blocked',
      reason: reasonSanitized,
    },
  })

  return { user: updated }
}

// ===========================================================================
// unblockUser (F1 previousStatus)
// ===========================================================================

export type UnblockUserDeps = {
  userStore: UserStore
  adminId: string
  requestId: string
  /**
   * F1 review fix — Estado para o qual o user deve voltar após unblock.
   * - 'pending': force user a passar por approval flow novamente
   * - 'active': caso comum (user já era active antes de ser blocked)
   * - 'blocked': inválido (cycle)
   * Default: deriva de emailVerified — null → 'pending', Date → 'active'.
   */
  previousStatus?: 'pending' | 'active'
}

export type UnblockUserResult = {
  user: User
}

export async function unblockUser(
  userId: string,
  deps: UnblockUserDeps,
): Promise<UnblockUserResult> {
  const user = await deps.userStore.findById(userId)
  if (!user) {
    throw new AdminApprovalError(`user ${userId} not found`, 'NOT_FOUND')
  }
  if (user.status !== 'blocked') {
    throw new AdminApprovalError(
      `cannot unblock user in status '${user.status}' (must be 'blocked')`,
      'INVALID_STATE',
    )
  }

  // F1 — Decidir estado de destino.
  // Se caller passou previousStatus, respeitamos (mas rejeitamos 'blocked').
  // Senão, derivamos: emailVerified=null → 'pending' (precisa verificar);
  // emailVerified=Date → 'active' (já tinha sido aprovado antes).
  let targetStatus: 'pending' | 'active'
  if (deps.previousStatus !== undefined) {
    if ((deps.previousStatus as string) === 'blocked') {
      throw new AdminApprovalError(
        'invalid previousStatus "blocked" (would create cycle)',
        'INVALID_STATE',
      )
    }
    targetStatus = deps.previousStatus
  } else {
    targetStatus = user.emailVerified === null ? 'pending' : 'active'
  }

  await deps.userStore.updateStatus(userId, targetStatus)
  const updated = (await deps.userStore.findById(userId))!

  auditLog({
    endpoint: 'admin/users/unblock',
    action: 'update',
    userId: deps.adminId,
    requestId: deps.requestId,
    resource: truncateForLog(userId, 8),
    metadata: {
      targetEmail: truncateForLog(updated.email, 4),
      previousStatus: 'blocked',
      newStatus: targetStatus,
    },
  })

  return { user: updated }
}

// ===========================================================================
// notifyAdminsNewPendingUser — gancho do verify-email flow
// SEC-11 review fix — dedupe + lowercase emails
// ===========================================================================

export type NotifyAdminsDeps = {
  user: User
  adminEmails: string[]
  mailer: Mailer
  baseUrl: string
  requestId: string
}

export type NotifyAdminsResult = {
  sent: number
  failed: number
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function notifyAdminsNewPendingUser(
  deps: NotifyAdminsDeps,
): Promise<NotifyAdminsResult> {
  // SEC-11 + LOGIC-16 review fix — dedupe (case-insensitive) e remove self-notify
  const userEmailLower = deps.user.email.toLowerCase()
  const dedupedAdmins = Array.from(
    new Set(deps.adminEmails.map((e) => e.trim().toLowerCase())),
  ).filter((e) => e.length > 0 && e !== userEmailLower)

  if (dedupedAdmins.length === 0) {
    return { sent: 0, failed: 0 }
  }

  const adminUrl = `${deps.baseUrl.replace(/\/$/, '')}/admin/users`
  const tpl = adminNotifyNewUserTemplate({
    newUserEmail: deps.user.email,
    newUserFirstName: deps.user.firstName,
    newUserLastName: deps.user.lastName,
    adminUrl,
  })

  let sent = 0
  let failed = 0

  for (const adminEmail of dedupedAdmins) {
    if (!EMAIL_RE.test(adminEmail)) {
      failed += 1
      auditLog({
        endpoint: 'admin/notify-new-pending',
        action: 'execute',
        userId: deps.user.id,
        requestId: deps.requestId,
        metadata: {
          outcome: 'invalid_admin_email',
          adminEmailTruncated: truncateForLog(adminEmail, 4),
        },
      })
      continue
    }

    try {
      await deps.mailer.send({
        to: adminEmail,
        subject: tpl.subject,
        html: tpl.html,
        text: tpl.text,
      })
      sent += 1
    } catch (err) {
      failed += 1
      const message =
        err instanceof MailerError
          ? err.message
          : err instanceof Error
            ? err.message
            : String(err)
      auditLog({
        endpoint: 'admin/notify-new-pending',
        action: 'execute',
        userId: truncateForLog(deps.user.id, 8),
        requestId: deps.requestId,
        metadata: {
          outcome: 'mailer_failure',
          adminEmailTruncated: truncateForLog(adminEmail, 4),
          error: message.slice(0, 200),
        },
      })
    }
  }

  return { sent, failed }
}
