import { describe, expect, it, vi } from 'vitest'
import { RateLimiter } from '../rateLimit'
import { UserServiceError, type AuthenticatedUser } from '../userService'
import type { UserStore } from '../userStoreTypes'
import { LOGIN_IP_LIMIT, registerLoginFailure } from './loginFlood'
import { credentialsAuthorize } from './credentialsAuthorize'

// Orquestração do login com flood control. O provider de credenciais delega a
// esta função pura/testável: aplica o flood (IP + conta) antes de gastar o hash,
// registra falhas e limpa o bucket da conta no sucesso.

const ACTIVE_USER: AuthenticatedUser = {
  id: '42',
  email: 'alice@dasa.com.br',
  firstName: 'Alice',
  lastName: null,
  roles: ['authenticated'],
  status: 'active',
  emailVerified: true,
}

// Store fake — não é exercido diretamente (validate é mockado), só repassado.
const store = {} as unknown as UserStore

function requestFrom(ip: string): Request {
  return new Request('https://portal.dasa.com.br/api/auth/callback/credentials', {
    method: 'POST',
    headers: { 'x-forwarded-for': ip },
  })
}

describe('credentialsAuthorize', () => {
  it('retorna o usuário autenticado quando as credenciais são válidas', async () => {
    const limiter = new RateLimiter()
    const validate = vi.fn().mockResolvedValue(ACTIVE_USER)

    const user = await credentialsAuthorize(
      { identifier: 'alice@dasa.com.br', password: 'segredo' },
      requestFrom('10.0.0.1'),
      { validate, store, limiter },
    )

    expect(user).toEqual(ACTIVE_USER)
    expect(validate).toHaveBeenCalledWith(
      { identifier: 'alice@dasa.com.br', password: 'segredo' },
      { store },
    )
  })

  it('aceita o alias `email` quando `identifier` está ausente', async () => {
    const limiter = new RateLimiter()
    const validate = vi.fn().mockResolvedValue(ACTIVE_USER)

    await credentialsAuthorize(
      { email: 'alice@dasa.com.br', password: 'segredo' },
      requestFrom('10.0.0.1'),
      { validate, store, limiter },
    )

    expect(validate).toHaveBeenCalledWith(
      { identifier: 'alice@dasa.com.br', password: 'segredo' },
      { store },
    )
  })

  it('limpa o bucket de flood da conta após um login bem-sucedido', async () => {
    const limiter = new RateLimiter()
    // 4 falhas prévias da conta (abaixo do limite de 5) deixam a conta "quente".
    for (let i = 0; i < 4; i++) {
      registerLoginFailure('10.0.0.9', 'alice@dasa.com.br', { limiter })
    }
    const validate = vi.fn().mockResolvedValue(ACTIVE_USER)

    await credentialsAuthorize(
      { identifier: 'Alice@dasa.com.br', password: 'segredo' },
      requestFrom('10.0.0.1'),
      { validate, store, limiter },
    )

    // clear-on-success: o contador da conta foi zerado.
    expect(limiter.isAllowed('login_user', 5, 6 * 60 * 60 * 1000, 'alice@dasa.com.br')).toBe(
      true,
    )
  })

  it('retorna null e registra a falha quando as credenciais são inválidas', async () => {
    const limiter = new RateLimiter()
    const validate = vi
      .fn()
      .mockRejectedValue(new UserServiceError('Credenciais inválidas.', 'INVALID_CREDENTIALS', 401))

    const user = await credentialsAuthorize(
      { identifier: 'alice@dasa.com.br', password: 'errada' },
      requestFrom('10.0.0.7'),
      { validate, store, limiter },
    )

    expect(user).toBeNull()
    // A falha foi contabilizada nos buckets de IP e de conta.
    expect(limiter.isAllowed('login_ip', 1, 60 * 60 * 1000, '10.0.0.7')).toBe(false)
    expect(limiter.isAllowed('login_user', 1, 6 * 60 * 60 * 1000, 'alice@dasa.com.br')).toBe(false)
  })

  it('NÃO registra flood quando a falha é de infraestrutura (não-credencial)', async () => {
    const limiter = new RateLimiter()
    // Ex.: banco indisponível — resolveAccountForLogin lança um erro genérico.
    const validate = vi.fn().mockRejectedValue(new Error('cloud sql indisponível'))

    const user = await credentialsAuthorize(
      { identifier: 'alice@dasa.com.br', password: 'segredo' },
      requestFrom('10.0.0.8'),
      { validate, store, limiter },
    )

    expect(user).toBeNull()
    // Nenhuma falha foi contabilizada — uma instabilidade de infra não pode
    // bloquear contas legítimas.
    expect(limiter.isAllowed('login_ip', 1, 60 * 60 * 1000, '10.0.0.8')).toBe(true)
    expect(limiter.isAllowed('login_user', 1, 6 * 60 * 60 * 1000, 'alice@dasa.com.br')).toBe(true)
  })

  it('NÃO registra flood quando a conta está bloqueada/não-ativada', async () => {
    const limiter = new RateLimiter()
    const validate = vi
      .fn()
      .mockRejectedValue(new UserServiceError('Conta bloqueada.', 'BLOCKED', 403))

    const user = await credentialsAuthorize(
      { identifier: 'alice@dasa.com.br', password: 'segredo' },
      requestFrom('10.0.0.11'),
      { validate, store, limiter },
    )

    expect(user).toBeNull()
    expect(limiter.isAllowed('login_ip', 1, 60 * 60 * 1000, '10.0.0.11')).toBe(true)
  })

  it('bloqueia (null) SEM verificar credenciais quando o IP excedeu o limite', async () => {
    const limiter = new RateLimiter()
    for (let i = 0; i < LOGIN_IP_LIMIT; i++) {
      registerLoginFailure('10.0.0.13', `outro${i}@dasa.com.br`, { limiter })
    }
    const validate = vi.fn().mockResolvedValue(ACTIVE_USER)

    const user = await credentialsAuthorize(
      { identifier: 'alice@dasa.com.br', password: 'segredo' },
      requestFrom('10.0.0.13'),
      { validate, store, limiter },
    )

    expect(user).toBeNull()
    // Sob flood, NÃO gastamos o hash — validate nunca é chamado.
    expect(validate).not.toHaveBeenCalled()
  })

  it('não quebra quando não há request (IP cai no bucket "unknown")', async () => {
    const limiter = new RateLimiter()
    const validate = vi.fn().mockResolvedValue(ACTIVE_USER)

    const user = await credentialsAuthorize(
      { identifier: 'alice@dasa.com.br', password: 'segredo' },
      undefined,
      { validate, store, limiter },
    )

    expect(user).toEqual(ACTIVE_USER)
  })

  it('retorna null quando o payload não traz identifier nem senha', async () => {
    const limiter = new RateLimiter()
    const validate = vi
      .fn()
      .mockRejectedValue(new UserServiceError('Credenciais inválidas.', 'INVALID_CREDENTIALS', 401))

    const user = await credentialsAuthorize({}, requestFrom('10.0.0.1'), {
      validate,
      store,
      limiter,
    })

    expect(user).toBeNull()
  })
})
