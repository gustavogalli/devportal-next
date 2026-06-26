import { describe, expect, it } from 'vitest'
import { normalizeUsername } from './usernameNormalize'

describe('normalizeUsername', () => {
  it('mantém um nome de usuário válido informado', () => {
    expect(normalizeUsername('alice.silva', 'a@x.com')).toBe('alice.silva')
  })

  it('deriva da parte local do email quando vazio', () => {
    expect(normalizeUsername('', 'joao.souza@dasa.com.br')).toBe('joao.souza')
    expect(normalizeUsername(null, 'Maria@x.com')).toBe('maria')
  })

  it('descarta o prefixo técnico email_registration_ e deriva do email', () => {
    expect(normalizeUsername('email_registration_123', 'carlos@x.com')).toBe('carlos')
  })

  it('limpa caracteres especiais e pontuação nas pontas', () => {
    expect(normalizeUsername(undefined, '_.john+doe!@x.com')).toBe('john.doe')
  })

  it('cai para "user" quando a parte local não tem caracteres válidos', () => {
    expect(normalizeUsername('', '+++@x.com')).toBe('user')
  })
})
