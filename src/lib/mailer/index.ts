import { getEnv } from '../env'
import { InMemoryMailer } from './inMemory'
import { NoOpMailer } from './noop'
import { NodemailerMailer } from './nodemailer'
import type { Mailer } from './types'

// Phase 5 Wave 11.1.1 — Mailer factory + singleton.
//
// Decisão runtime:
// - SMTP_HOST presente → NodemailerMailer (HML/prod com SMTP DASA)
// - SMTP_HOST ausente E NODE_ENV != production → InMemoryMailer (dev/test)
// - SMTP_HOST ausente E NODE_ENV = production → NoOpMailer (fail-soft): os fluxos
//   (register/approve/reset) operam normalmente e reportam mailQueued=false em vez
//   de quebrar. Configurar SMTP_HOST quando a credencial O365 estiver disponível.

let cached: Mailer | undefined

export function getMailer(): Mailer {
  if (cached) return cached
  const env = getEnv()

  if (env.SMTP_HOST) {
    cached = new NodemailerMailer({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      ...(env.SMTP_USER ? { user: env.SMTP_USER } : {}),
      ...(env.SMTP_PASS ? { pass: env.SMTP_PASS } : {}),
      from: env.SMTP_FROM ?? 'no-reply@dasa.com.br',
      tls: env.SMTP_TLS,
    })
    return cached
  }

  if (env.NODE_ENV === 'production') {
    // Sem SMTP em produção: NÃO derruba os fluxos. O NoOpMailer reporta
    // indisponibilidade no send (NOT_CONFIGURED) e os fluxos tratam fail-soft.
    console.warn(
      '[mailer] SMTP_HOST ausente em produção — e-mails NÃO serão enviados ' +
        '(no-op até configurar SMTP_HOST). register/reset/approve seguem operando.',
    )
    cached = new NoOpMailer()
    return cached
  }

  cached = new InMemoryMailer({
    defaultFrom: env.SMTP_FROM ?? 'no-reply@dasa.local',
  })
  return cached
}

/** Test-only — limpa singleton para próximo getMailer() recriar. */
export function resetMailerForTests(): void {
  cached = undefined
}

export type { Mailer, MailMessage, MailSendResult } from './types'
export { MailerError } from './types'
