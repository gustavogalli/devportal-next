import { randomBytes } from 'node:crypto'
import { type MailMessage, type MailSendResult, type Mailer, MailerError } from './types'

// Phase 5 Wave 11.1.1 — InMemoryMailer.
//
// Captura mensagens em outbox local. Usado em testes (assertion) e em
// dev/test quando SMTP_HOST ausente. NÃO usa em prod.
//
// Header-injection defense (CWE-93): rejeita CR/LF em todos os headers
// (to, from, subject, replyTo). RFC 5322 §2.2 proíbe CR/LF em header
// values. Nodemailer também defende, mas defesa-em-camadas é melhor.

const CRLF_RE = /[\r\n]/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_SUBJECT_LENGTH = 998 // RFC 5322 §2.1.1

export type InMemoryMailerOptions = {
  /** Endereço remetente default. Pode ser sobrescrito por MailMessage.from. */
  defaultFrom?: string
}

export type CapturedMessage = MailMessage & {
  messageId: string
  sentAt: Date
  from: string
}

export class InMemoryMailer implements Mailer {
  readonly outbox: CapturedMessage[] = []

  constructor(private readonly options: InMemoryMailerOptions) {}

  async send(message: MailMessage): Promise<MailSendResult> {
    validate(message, this.options.defaultFrom)

    const from = message.from ?? this.options.defaultFrom!
    const messageId = `im-${randomBytes(8).toString('hex')}`
    const sentAt = new Date()

    this.outbox.push({
      ...message,
      from,
      messageId,
      sentAt,
    })

    return { messageId, sentAt }
  }

  reset(): void {
    this.outbox.length = 0
  }

  lastByTo(to: string): CapturedMessage | undefined {
    for (let i = this.outbox.length - 1; i >= 0; i--) {
      if (this.outbox[i]!.to === to) return this.outbox[i]
    }
    return undefined
  }
}

function validate(message: MailMessage, defaultFrom: string | undefined): void {
  if (!message.subject || message.subject.length === 0) {
    throw new MailerError('subject is required', 'INVALID_INPUT')
  }
  if (message.subject.length > MAX_SUBJECT_LENGTH) {
    throw new MailerError(
      `subject exceeds ${MAX_SUBJECT_LENGTH} chars (RFC 5322 §2.1.1)`,
      'INVALID_INPUT',
    )
  }
  if (!message.html || message.html.length === 0) {
    throw new MailerError('html body is required', 'INVALID_INPUT')
  }
  // CRLF / header-injection checks PRIMEIRO — antes do formato check,
  // para que ataques tipo `to: "a@b\nBcc: c@d"` retornem código semântico
  // HEADER_INJECTION (não INVALID_INPUT genérico).
  if (CRLF_RE.test(message.to)) {
    throw new MailerError('to contains CR/LF (header injection)', 'HEADER_INJECTION')
  }
  if (CRLF_RE.test(message.subject)) {
    throw new MailerError(
      'subject contains CR/LF (header injection)',
      'HEADER_INJECTION',
    )
  }
  if (message.from && CRLF_RE.test(message.from)) {
    throw new MailerError('from contains CR/LF (header injection)', 'HEADER_INJECTION')
  }
  if (message.replyTo && CRLF_RE.test(message.replyTo)) {
    throw new MailerError(
      'replyTo contains CR/LF (header injection)',
      'HEADER_INJECTION',
    )
  }
  // Formato check depois de CRLF — to válido + sem CRLF.
  if (!EMAIL_RE.test(message.to)) {
    throw new MailerError('to is not a valid email', 'INVALID_INPUT')
  }
  const effectiveFrom = message.from ?? defaultFrom
  if (!effectiveFrom) {
    throw new MailerError(
      'mailer requires `defaultFrom` (env SMTP_FROM) or explicit `from` per message',
      'NOT_CONFIGURED',
    )
  }
}
