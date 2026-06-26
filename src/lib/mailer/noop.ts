import { MailerError } from './types'
import type { Mailer, MailMessage, MailSendResult } from './types'

/**
 * Mailer no-op para produção SEM SMTP configurado. Diferente do antigo fail-loud
 * (que derrubava register/approve/reset na construção do mailer), o NoOpMailer é
 * construído normalmente e só o `send` lança MailerError NOT_CONFIGURED — que os
 * fluxos tratam fail-soft, reportando que o e-mail não foi enfileirado
 * (mailQueued=false) sem quebrar a operação. Trocar por NodemailerMailer assim
 * que SMTP_HOST estiver no env (credencial O365).
 */
export class NoOpMailer implements Mailer {
  async send(_message: MailMessage): Promise<MailSendResult> {
    void _message
    throw new MailerError(
      'SMTP não configurado — e-mail não enviado (configure SMTP_HOST).',
      'NOT_CONFIGURED',
    )
  }
}
