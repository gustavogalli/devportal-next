import nodemailer from 'nodemailer'
import { type MailMessage, type MailSendResult, type Mailer, MailerError } from './types'

// Phase 5 Wave 11.1.1 — NodemailerMailer.
//
// Implementação real para HML/prod com SMTP DASA (Q-ARCH-02 pending ops creds).
// Compartilha o connection pool do nodemailer entre chamadas via construtor.
//
// Defense-in-depth: mesmas CRLF/header-injection checks da InMemoryMailer
// antes de chamar transporter.sendMail. Nodemailer também defende, mas
// defesa em camadas é cravada nas regras DASA.

const CRLF_RE = /[\r\n]/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_SUBJECT_LENGTH = 998

export type NodemailerMailerOptions = {
  host: string
  port: number
  user?: string
  pass?: string
  from: string
  tls: boolean
}

export class NodemailerMailer implements Mailer {
  private readonly transporter: ReturnType<typeof nodemailer.createTransport>
  private readonly defaultFrom: string

  constructor(options: NodemailerMailerOptions) {
    this.defaultFrom = options.from
    const useTls = options.tls
    this.transporter = nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.port === 465, // explicit TLS na porta 465; STARTTLS quando tls=true
      auth: options.user && options.pass ? { user: options.user, pass: options.pass } : undefined,
      requireTLS: useTls,
      // Relay send-only DASA (mail.dasa.com.br:25, sem auth, rede interna): tls=false
      // ⇒ NUNCA tentar STARTTLS (ignoreTLS) e não validar cert (sem DNS público).
      ignoreTLS: !useTls,
      ...(useTls ? {} : { tls: { rejectUnauthorized: false } }),
      // Fail-fast se o relay estiver inalcançável (ex.: fora da rede corporativa)
      // ⇒ o caller faz fail-soft (mailQueued:false) em vez de pendurar a request.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })
  }

  async send(message: MailMessage): Promise<MailSendResult> {
    validate(message)
    const from = message.from ?? this.defaultFrom

    try {
      const info = await this.transporter.sendMail({
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        ...(message.text !== undefined ? { text: message.text } : {}),
        ...(message.replyTo !== undefined ? { replyTo: message.replyTo } : {}),
      })
      return { messageId: info.messageId, sentAt: new Date() }
    } catch (cause) {
      throw new MailerError(
        `SMTP transport failure: ${cause instanceof Error ? cause.message : String(cause)}`,
        'TRANSPORT_FAILURE',
        cause,
      )
    }
  }
}

function validate(message: MailMessage): void {
  if (!message.subject || message.subject.length === 0) {
    throw new MailerError('subject is required', 'INVALID_INPUT')
  }
  if (message.subject.length > MAX_SUBJECT_LENGTH) {
    throw new MailerError(
      `subject exceeds ${MAX_SUBJECT_LENGTH} chars`,
      'INVALID_INPUT',
    )
  }
  if (!message.html || message.html.length === 0) {
    throw new MailerError('html body is required', 'INVALID_INPUT')
  }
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
  if (!EMAIL_RE.test(message.to)) {
    throw new MailerError('to is not a valid email', 'INVALID_INPUT')
  }
}
