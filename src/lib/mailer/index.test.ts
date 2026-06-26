import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// vi.mock para nodemailer (consistente com nodemailer.test.ts)
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn().mockReturnValue({ sendMail: vi.fn() }) },
  createTransport: vi.fn().mockReturnValue({ sendMail: vi.fn() }),
}))

import { __resetEnvForTests } from '../env'

describe('mailer factory — getMailer() (Wave 11.1.1)', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    __resetEnvForTests()
    // Reset apenas vars que afetam mailer
    delete process.env.SMTP_HOST
    delete process.env.SMTP_USER
    delete process.env.SMTP_PASS
    delete process.env.SMTP_FROM
    process.env.SMTP_PORT = '587'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    __resetEnvForTests()
  })

  it('retorna InMemoryMailer quando SMTP_HOST ausente (dev/test)', async () => {
    process.env.SMTP_FROM = 'no-reply@dasa.com.br'
    const { getMailer, resetMailerForTests } = await import('./index')
    resetMailerForTests()
    const m = getMailer()
    expect(m.constructor.name).toBe('InMemoryMailer')
  })

  it('retorna NodemailerMailer quando SMTP_HOST presente (HML/prod)', async () => {
    process.env.SMTP_HOST = 'smtp.dasa.com.br'
    process.env.SMTP_USER = 'no-reply'
    process.env.SMTP_PASS = 'secret'
    process.env.SMTP_FROM = 'no-reply@dasa.com.br'
    const { getMailer, resetMailerForTests } = await import('./index')
    resetMailerForTests()
    const m = getMailer()
    expect(m.constructor.name).toBe('NodemailerMailer')
  })

  it('cacheia instância entre chamadas (singleton)', async () => {
    process.env.SMTP_FROM = 'no-reply@dasa.com.br'
    const { getMailer, resetMailerForTests } = await import('./index')
    resetMailerForTests()
    const m1 = getMailer()
    const m2 = getMailer()
    expect(m1).toBe(m2)
  })

  it('resetMailerForTests() limpa singleton (permite re-criação)', async () => {
    process.env.SMTP_FROM = 'no-reply@dasa.com.br'
    const { getMailer, resetMailerForTests } = await import('./index')
    resetMailerForTests()
    const m1 = getMailer()
    resetMailerForTests()
    const m2 = getMailer()
    expect(m1).not.toBe(m2)
  })

  it('usa NoOpMailer (fail-soft) se NODE_ENV=production E SMTP_HOST ausente', async () => {
    // NODE_ENV é readonly nos types — cast como AGENTS.md sugere
    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
    // Sem SMTP_HOST: NÃO derruba os fluxos na construção — vira NoOpMailer.
    process.env.AUTH_SECRET = 'x'.repeat(40)
    process.env.DRUPAL_BASE_URL = 'https://portal-desenvolvedor-01-hml.dasa.com.br'
    process.env.APIGEE_ORG = 'prj-apigee-diag-hml'
    process.env.APIGEE_ENV = 'hml'
    const { getMailer, resetMailerForTests } = await import('./index')
    const { MailerError } = await import('./types')
    resetMailerForTests()
    // Construção não lança; o send reporta NOT_CONFIGURED (fluxos tratam fail-soft).
    const mailer = getMailer()
    await expect(
      mailer.send({ to: 'a@b.com', subject: 's', html: '<p>x</p>' }),
    ).rejects.toBeInstanceOf(MailerError)
  })
})
