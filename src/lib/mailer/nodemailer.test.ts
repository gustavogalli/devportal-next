import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NodemailerMailer } from './nodemailer'
import { MailerError } from './types'

// Mock nodemailer.createTransport — não fazemos network real em tests.
type SendMailFn = (opts: unknown) => Promise<{ messageId: string }>

vi.mock('nodemailer', () => {
  const sendMailMock = vi.fn<SendMailFn>()
  const createTransportMock = vi.fn().mockReturnValue({ sendMail: sendMailMock })
  return {
    default: {
      createTransport: createTransportMock,
    },
    createTransport: createTransportMock,
    __sendMailMock: sendMailMock,
    __createTransportMock: createTransportMock,
  }
})

describe('NodemailerMailer (Wave 11.1.1)', () => {
  let mailer: NodemailerMailer
  let sendMailMock: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    const nm = (await import('nodemailer')) as unknown as {
      __sendMailMock: ReturnType<typeof vi.fn>
    }
    sendMailMock = nm.__sendMailMock
    sendMailMock.mockReset()
    mailer = new NodemailerMailer({
      host: 'smtp.dasa.com.br',
      port: 587,
      user: 'no-reply',
      pass: 'secret',
      from: 'no-reply@dasa.com.br',
      tls: true,
    })
  })

  it('chama transporter.sendMail com from/to/subject/html', async () => {
    sendMailMock.mockResolvedValueOnce({ messageId: '<abc@dasa.com.br>' })

    const result = await mailer.send({
      to: 'alice@example.com',
      subject: 'Confirme seu email',
      html: '<p>oi</p>',
    })

    expect(sendMailMock).toHaveBeenCalledTimes(1)
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'no-reply@dasa.com.br',
        to: 'alice@example.com',
        subject: 'Confirme seu email',
        html: '<p>oi</p>',
      }),
    )
    expect(result.messageId).toBe('<abc@dasa.com.br>')
    expect(result.sentAt).toBeInstanceOf(Date)
  })

  it('propaga replyTo e text quando fornecidos', async () => {
    sendMailMock.mockResolvedValueOnce({ messageId: '<x>' })

    await mailer.send({
      to: 'a@b.co',
      subject: 'S',
      html: '<p>x</p>',
      text: 'x',
      replyTo: 'suporte@dasa.com.br',
    })

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        replyTo: 'suporte@dasa.com.br',
        text: 'x',
      }),
    )
  })

  it('rejeita CRLF em subject ANTES de chamar transporter (defense-in-depth)', async () => {
    await expect(
      mailer.send({
        to: 'a@b.co',
        subject: 'Hi\r\nBcc: attacker@evil.com',
        html: '<p>x</p>',
      }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'HEADER_INJECTION' })
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('mapeia erro do transporter para MailerError TRANSPORT_FAILURE', async () => {
    sendMailMock.mockRejectedValueOnce(new Error('connection refused'))

    let caught: unknown
    try {
      await mailer.send({ to: 'a@b.co', subject: 'S', html: '<p>x</p>' })
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(MailerError)
    expect((caught as MailerError).code).toBe('TRANSPORT_FAILURE')
    expect((caught as MailerError).cause).toBeInstanceOf(Error)
  })

  it('preserva from override do MailMessage', async () => {
    sendMailMock.mockResolvedValueOnce({ messageId: '<x>' })

    await mailer.send({
      to: 'a@b.co',
      subject: 'S',
      html: '<p>x</p>',
      from: 'override@dasa.com.br',
    })

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'override@dasa.com.br' }),
    )
  })

  it('relay send-only DASA (porta 25, sem auth, tls=false): plaintext + ignoreTLS + auth undefined', async () => {
    const nm = (await import('nodemailer')) as unknown as {
      __createTransportMock: ReturnType<typeof vi.fn>
    }
    nm.__createTransportMock.mockClear()

    new NodemailerMailer({
      host: 'mail.dasa.com.br',
      port: 25,
      from: 'no-reply@dasa.com.br',
      tls: false,
    })

    expect(nm.__createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'mail.dasa.com.br',
        port: 25,
        secure: false,
        auth: undefined,
        requireTLS: false,
        ignoreTLS: true,
        tls: { rejectUnauthorized: false },
      }),
    )
  })

  it('com tls=true força STARTTLS (requireTLS) e NÃO ignora TLS', async () => {
    const nm = (await import('nodemailer')) as unknown as {
      __createTransportMock: ReturnType<typeof vi.fn>
    }
    nm.__createTransportMock.mockClear()

    new NodemailerMailer({
      host: 'smtp.dasa.com.br',
      port: 587,
      user: 'u',
      pass: 'p',
      from: 'a@b.co',
      tls: true,
    })

    expect(nm.__createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        requireTLS: true,
        ignoreTLS: false,
        auth: { user: 'u', pass: 'p' },
      }),
    )
  })
})
