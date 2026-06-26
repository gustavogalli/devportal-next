// Phase 5 Wave 11.1.1 — Mailer abstraction.
//
// Owner cravou 2026-06-16: fluxo de aprovação Drupal original portado para
// Node + parte de emails. Sem SSO/SAML/OIDC.
//
// Interface única que serve InMemoryMailer (testes/dev) e NodemailerMailer
// (HML/prod com SMTP DASA). Trocados via factory `getMailer()` baseada em
// SMTP_HOST disponível.

export type MailMessage = {
  to: string
  subject: string
  html: string
  /** Optional plain-text fallback. Auto-derivado do HTML se ausente. */
  text?: string
  /** Optional override do remetente; default = SMTP_FROM (env). */
  from?: string
  /** Optional Reply-To (DASA pode querer no-reply→suporte). */
  replyTo?: string
}

export type MailSendResult = {
  /** ID de mensagem opaco do transporter (Nodemailer Message-Id ou ULID em-memory). */
  messageId: string
  /** Timestamp UTC de envio (server-side). */
  sentAt: Date
}

export interface Mailer {
  /**
   * Envia email. Pode lançar MailerError (validation/header injection/transport).
   * Em modo in-memory, persiste no outbox para inspeção.
   */
  send(message: MailMessage): Promise<MailSendResult>
}

export class MailerError extends Error {
  override readonly name = 'MailerError'
  constructor(
    message: string,
    public readonly code:
      | 'INVALID_INPUT'
      | 'HEADER_INJECTION'
      | 'TRANSPORT_FAILURE'
      | 'NOT_CONFIGURED',
    override readonly cause?: unknown,
  ) {
    super(message)
  }
}
