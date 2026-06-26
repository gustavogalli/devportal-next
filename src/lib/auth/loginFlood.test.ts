import { describe, expect, it } from 'vitest'
import { RateLimiter } from '../rateLimit'
import {
  clearLoginAccountFlood,
  isLoginFloodBlocked,
  LOGIN_ACCOUNT_LIMIT,
  LOGIN_ACCOUNT_WINDOW_MS,
  LOGIN_IP_LIMIT,
  loginAccountKey,
  registerLoginFailure,
} from './loginFlood'

// Mecânica de flood/rate-limit de login (port do contrato de proteção contra
// brute-force). Conta FALHAS, não tentativas: cada falha incrementa os buckets
// de IP e de conta; um login bem-sucedido limpa o bucket da conta. Limites
// separados: IP alto (NAT compartilhado), conta baixo.

describe('loginAccountKey', () => {
  it('normaliza o identificador (trim + lowercase) para uma única chave de conta', () => {
    expect(loginAccountKey('  Alice@Example.com  ')).toBe('alice@example.com')
    expect(loginAccountKey('AdminUser')).toBe('adminuser')
  })

  it('é estável entre variações de caixa do mesmo identificador', () => {
    expect(loginAccountKey('User@DASA.com.br')).toBe(loginAccountKey('user@dasa.com.br'))
  })
})

describe('isLoginFloodBlocked', () => {
  it('não bloqueia abaixo dos limites de IP e de conta', () => {
    const limiter = new RateLimiter()
    expect(isLoginFloodBlocked('10.0.0.1', 'a@b.com', { limiter })).toEqual({
      blocked: false,
      scope: null,
    })
  })

  it('bloqueia por IP após atingir o limite de falhas por IP', () => {
    const limiter = new RateLimiter()
    for (let i = 0; i < LOGIN_IP_LIMIT; i++) {
      registerLoginFailure('10.0.0.9', `user${i}@b.com`, { limiter })
    }
    const result = isLoginFloodBlocked('10.0.0.9', 'novo@b.com', { limiter })
    expect(result.blocked).toBe(true)
    expect(result.scope).toBe('ip')
  })

  it('bloqueia por conta após atingir o limite de falhas por conta (mesmo de IPs variados)', () => {
    const limiter = new RateLimiter()
    for (let i = 0; i < LOGIN_ACCOUNT_LIMIT; i++) {
      registerLoginFailure(`10.0.0.${i}`, 'alvo@b.com', { limiter })
    }
    const result = isLoginFloodBlocked('10.0.0.250', 'Alvo@b.com', { limiter })
    expect(result.blocked).toBe(true)
    expect(result.scope).toBe('account')
  })

  it('avalia o IP antes da conta quando ambos excedem', () => {
    const limiter = new RateLimiter()
    for (let i = 0; i < LOGIN_IP_LIMIT; i++) {
      registerLoginFailure('10.0.0.5', 'alvo@b.com', { limiter })
    }
    expect(isLoginFloodBlocked('10.0.0.5', 'alvo@b.com', { limiter }).scope).toBe('ip')
  })

  it('a conta travada volta a poder logar quando a janela de falhas desliza (recuperação sem precisar de sucesso/clear)', () => {
    const limiter = new RateLimiter()
    const t0 = 1_000_000
    for (let i = 0; i < LOGIN_ACCOUNT_LIMIT; i++) {
      registerLoginFailure('10.0.0.1', 'alvo@b.com', { limiter, now: t0 })
    }
    // Travada logo após os erros…
    expect(isLoginFloodBlocked('10.0.0.9', 'alvo@b.com', { limiter, now: t0 }).blocked).toBe(true)
    // …e liberada assim que a janela de conta passa — sem depender de um login
    // bem-sucedido (que o gate-antes-de-validar nem deixaria acontecer).
    const afterWindow = t0 + LOGIN_ACCOUNT_WINDOW_MS + 1
    expect(
      isLoginFloodBlocked('10.0.0.9', 'alvo@b.com', { limiter, now: afterWindow }).blocked,
    ).toBe(false)
  })
})

describe('clearLoginAccountFlood', () => {
  it('zera o contador de falhas da conta (login bem-sucedido) sem afetar o IP', () => {
    const limiter = new RateLimiter()
    for (let i = 0; i < LOGIN_ACCOUNT_LIMIT; i++) {
      registerLoginFailure('10.0.0.1', 'alvo@b.com', { limiter })
    }
    expect(isLoginFloodBlocked('10.0.0.250', 'alvo@b.com', { limiter }).blocked).toBe(true)

    clearLoginAccountFlood('Alvo@b.com', { limiter })

    // A conta foi liberada…
    expect(isLoginFloodBlocked('10.0.0.250', 'alvo@b.com', { limiter })).toEqual({
      blocked: false,
      scope: null,
    })
    // …mas o bucket de IP (falhas a partir de 10.0.0.1) permanece intacto.
    expect(limiter.isAllowed('login_ip', LOGIN_IP_LIMIT, 60_000, '10.0.0.1')).toBe(true)
  })
})
