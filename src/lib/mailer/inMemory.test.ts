import { beforeEach, describe, expect, it } from 'vitest'
import { InMemoryMailer } from './inMemory'
import { MailerError } from './types'

describe('InMemoryMailer (Wave 11.1.1)', () => {
  let mailer: InMemoryMailer

  beforeEach(() => {
    mailer = new InMemoryMailer({ defaultFrom: 'no-reply@dasa.com.br' })
  })

  it('persiste mensagem em outbox quando send() bem-sucedido', async () => {
    const result = await mailer.send({
      to: 'alice@example.com',
      subject: 'Confirme seu email',
      html: '<p>Click <a href="https://x">aqui</a></p>',
    })

    expect(result.messageId).toMatch(/^im-/)
    expect(result.sentAt).toBeInstanceOf(Date)
    expect(mailer.outbox).toHaveLength(1)
    const msg = mailer.outbox[0]!
    expect(msg.to).toBe('alice@example.com')
    expect(msg.subject).toBe('Confirme seu email')
    expect(msg.html).toContain('<a href="https://x">')
    expect(msg.from).toBe('no-reply@dasa.com.br')
    expect(msg.messageId).toBe(result.messageId)
  })

  it('aceita override de from explícito (sobrescreve defaultFrom)', async () => {
    await mailer.send({
      to: 'bob@example.com',
      subject: 'Welcome',
      html: '<p>ok</p>',
      from: 'support@dasa.com.br',
    })
    expect(mailer.outbox[0]!.from).toBe('support@dasa.com.br')
  })

  it('preserva replyTo quando fornecido', async () => {
    await mailer.send({
      to: 'bob@example.com',
      subject: 'Welcome',
      html: '<p>ok</p>',
      replyTo: 'suporte@dasa.com.br',
    })
    expect(mailer.outbox[0]!.replyTo).toBe('suporte@dasa.com.br')
  })

  it('rejeita CRLF em subject (header injection — CWE-93)', async () => {
    await expect(
      mailer.send({
        to: 'alice@example.com',
        subject: 'Hi\r\nBcc: attacker@evil.com',
        html: '<p>ok</p>',
      }),
    ).rejects.toMatchObject({
      name: 'MailerError',
      code: 'HEADER_INJECTION',
    })
    expect(mailer.outbox).toHaveLength(0)
  })

  it('rejeita CRLF em to (header injection)', async () => {
    await expect(
      mailer.send({
        to: 'alice@example.com\nBcc: attacker@evil.com',
        subject: 'Hi',
        html: '<p>ok</p>',
      }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'HEADER_INJECTION' })
  })

  it('rejeita CRLF em from override', async () => {
    await expect(
      mailer.send({
        to: 'alice@example.com',
        subject: 'Hi',
        html: '<p>ok</p>',
        from: 'spoof@dasa.com.br\r\nBcc: attacker',
      }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'HEADER_INJECTION' })
  })

  it('rejeita CRLF em replyTo', async () => {
    await expect(
      mailer.send({
        to: 'alice@example.com',
        subject: 'Hi',
        html: '<p>ok</p>',
        replyTo: 'spoof@dasa.com.br\nBcc: attacker',
      }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'HEADER_INJECTION' })
  })

  it('rejeita to com formato de email inválido', async () => {
    await expect(
      mailer.send({ to: 'not-an-email', subject: 'Hi', html: '<p>ok</p>' }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'INVALID_INPUT' })
  })

  it('rejeita subject vazio', async () => {
    await expect(
      mailer.send({ to: 'a@b.co', subject: '', html: '<p>ok</p>' }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'INVALID_INPUT' })
  })

  it('rejeita html vazio', async () => {
    await expect(
      mailer.send({ to: 'a@b.co', subject: 'Hi', html: '' }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'INVALID_INPUT' })
  })

  it('rejeita subject excessivamente longo (>998 chars — RFC 5322 §2.1.1 line length)', async () => {
    await expect(
      mailer.send({
        to: 'a@b.co',
        subject: 'x'.repeat(999),
        html: '<p>ok</p>',
      }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'INVALID_INPUT' })
  })

  it('reset() limpa outbox', async () => {
    await mailer.send({ to: 'a@b.co', subject: 'X', html: '<p>x</p>' })
    expect(mailer.outbox).toHaveLength(1)
    mailer.reset()
    expect(mailer.outbox).toHaveLength(0)
  })

  it('messageId é único entre envios', async () => {
    const r1 = await mailer.send({ to: 'a@b.co', subject: 'X', html: '<p>x</p>' })
    const r2 = await mailer.send({ to: 'a@b.co', subject: 'X', html: '<p>x</p>' })
    expect(r1.messageId).not.toBe(r2.messageId)
  })

  it('lança NOT_CONFIGURED quando defaultFrom ausente e from não fornecido', async () => {
    const m = new InMemoryMailer({}) // sem defaultFrom
    await expect(
      m.send({ to: 'a@b.co', subject: 'X', html: '<p>x</p>' }),
    ).rejects.toMatchObject({ name: 'MailerError', code: 'NOT_CONFIGURED' })
  })

  it('aceita explicit from quando defaultFrom ausente', async () => {
    const m = new InMemoryMailer({})
    const r = await m.send({
      to: 'a@b.co',
      subject: 'X',
      html: '<p>x</p>',
      from: 'override@dasa.com.br',
    })
    expect(r.messageId).toMatch(/^im-/)
    expect(m.outbox[0]!.from).toBe('override@dasa.com.br')
  })

  it('lastByTo() retorna última mensagem para destinatário (helper p/ testes)', async () => {
    await mailer.send({ to: 'a@b.co', subject: 'X1', html: '<p>x</p>' })
    await mailer.send({ to: 'b@b.co', subject: 'X2', html: '<p>x</p>' })
    await mailer.send({ to: 'a@b.co', subject: 'X3', html: '<p>x</p>' })
    expect(mailer.lastByTo('a@b.co')?.subject).toBe('X3')
    expect(mailer.lastByTo('b@b.co')?.subject).toBe('X2')
    expect(mailer.lastByTo('inexistente@b.co')).toBeUndefined()
  })

  it('verifica MailerError ser instância correta (tipo guard)', async () => {
    try {
      await mailer.send({
        to: 'a@b.co',
        subject: 'CRLF\r\nAttack',
        html: '<p>ok</p>',
      })
      throw new Error('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(MailerError)
      expect((err as MailerError).code).toBe('HEADER_INJECTION')
    }
  })
})
