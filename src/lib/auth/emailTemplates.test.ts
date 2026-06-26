import { describe, expect, it } from 'vitest'
import {
  adminNotifyNewUserTemplate,
  passwordResetTemplate,
  verifyEmailTemplate,
  welcomeTemplate,
} from './emailTemplates'

describe('emailTemplates (Wave 11.1.1)', () => {
  describe('verifyEmailTemplate', () => {
    it('inclui subject + html + text', () => {
      const t = verifyEmailTemplate({
        firstName: 'Alice',
        verifyUrl: 'https://x/verify?token=abc',
      })
      expect(t.subject).toContain('Confirme')
      expect(t.html).toContain('Alice')
      expect(t.html).toContain('https://x/verify?token=abc')
      expect(t.text).toContain('https://x/verify?token=abc')
    })

    it('fallback "Olá!" quando firstName=null', () => {
      const t = verifyEmailTemplate({
        firstName: null,
        verifyUrl: 'https://x/verify',
      })
      expect(t.html).toContain('Olá!')
    })

    it('HTML-escape firstName (XSS defense)', () => {
      const t = verifyEmailTemplate({
        firstName: '<script>alert(1)</script>',
        verifyUrl: 'https://x/verify',
      })
      expect(t.html).not.toContain('<script>')
      expect(t.html).toContain('&lt;script&gt;')
    })

    it('HTML-escape verifyUrl (defesa contra "onerror= attack)', () => {
      const t = verifyEmailTemplate({
        firstName: null,
        verifyUrl: 'https://x" onerror="alert(1)',
      })
      expect(t.html).not.toContain('onerror="alert')
      expect(t.html).toContain('&quot;')
    })

    it('subject nunca contém input dinâmico (defesa CRLF)', () => {
      const t1 = verifyEmailTemplate({
        firstName: 'Alice\r\nBcc: attacker',
        verifyUrl: 'https://x',
      })
      const t2 = verifyEmailTemplate({
        firstName: null,
        verifyUrl: 'https://x\r\nBcc: attacker',
      })
      expect(t1.subject).not.toMatch(/[\r\n]/)
      expect(t2.subject).not.toMatch(/[\r\n]/)
    })
  })

  describe('welcomeTemplate', () => {
    it('subject menciona aprovação', () => {
      const t = welcomeTemplate({ firstName: 'Bob', loginUrl: 'https://x/signin' })
      expect(t.subject).toMatch(/aprovada/i)
      expect(t.html).toContain('https://x/signin')
    })
  })

  describe('passwordResetTemplate', () => {
    it('inclui resetUrl + warning 1h', () => {
      const t = passwordResetTemplate({
        firstName: null,
        resetUrl: 'https://x/reset?token=xyz',
      })
      expect(t.subject).toMatch(/redefinir/i)
      expect(t.html).toContain('https://x/reset?token=xyz')
      expect(t.html).toMatch(/1 hora/i)
    })
  })

  describe('adminNotifyNewUserTemplate', () => {
    it('mostra email + nome + admin URL', () => {
      const t = adminNotifyNewUserTemplate({
        newUserEmail: 'new@dasa.com.br',
        newUserFirstName: 'New',
        newUserLastName: 'User',
        adminUrl: 'https://x/admin/users',
      })
      expect(t.html).toContain('new@dasa.com.br')
      expect(t.html).toContain('New User')
      expect(t.html).toContain('https://x/admin/users')
    })

    it('fallback "(sem nome)" se firstName e lastName ambos null', () => {
      const t = adminNotifyNewUserTemplate({
        newUserEmail: 'x@dasa.com.br',
        newUserFirstName: null,
        newUserLastName: null,
        adminUrl: 'https://x',
      })
      expect(t.html).toContain('(sem nome)')
    })

    it('HTML-escape email (defesa)', () => {
      const t = adminNotifyNewUserTemplate({
        newUserEmail: '<svg onload=alert(1)>@dasa.com.br',
        newUserFirstName: null,
        newUserLastName: null,
        adminUrl: 'https://x',
      })
      expect(t.html).not.toContain('<svg onload')
    })
  })
})
