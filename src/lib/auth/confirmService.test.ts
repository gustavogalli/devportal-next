import { describe, expect, it, vi } from 'vitest'
import { confirmEmailVerification, confirmPasswordReset } from './confirmService'
import type { TokenStore } from '../tokens'
import { UserStoreError } from '../userStoreTypes'
import type { UserStore } from '../userStoreTypes'

const NOW = new Date('2026-06-25T12:00:00Z')

function tokenStoreWith(record: { userId: string; tokenId: string } | null): TokenStore {
  return {
    findByHash: vi.fn(async () =>
      record
        ? { userId: record.userId, tokenId: record.tokenId, usedAt: null, expiresAt: new Date(NOW.getTime() + 3_600_000) }
        : null,
    ),
    markUsed: vi.fn(async () => true),
    findValid: vi.fn(),
    create: vi.fn(),
  } as unknown as TokenStore
}

function userStoreWith(overrides: Partial<UserStore> = {}): UserStore {
  return {
    markEmailVerified: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    ...overrides,
  } as unknown as UserStore
}

describe('confirmEmailVerification', () => {
  it('consome o token e marca o e-mail verificado', async () => {
    const userStore = userStoreWith()
    const result = await confirmEmailVerification('raw', {
      tokenStore: tokenStoreWith({ userId: 'u1', tokenId: 't1' }),
      userStore,
      now: () => NOW,
    })
    expect(result).toEqual({ ok: true })
    expect(userStore.markEmailVerified).toHaveBeenCalledWith('u1')
  })

  it('token inválido → mensagem genérica', async () => {
    const result = await confirmEmailVerification('raw', {
      tokenStore: tokenStoreWith(null),
      userStore: userStoreWith(),
      now: () => NOW,
    })
    expect(result).toEqual({ ok: false, code: 'INVALID', message: 'Link inválido ou expirado.' })
  })

  it('erro inesperado de infra (DB) → UNAVAILABLE e NÃO consome o token (T1: re-tentativa preservada)', async () => {
    const tokenStore = tokenStoreWith({ userId: 'u1', tokenId: 't1' })
    const userStore = userStoreWith({
      markEmailVerified: vi.fn(async () => {
        throw new Error('ECONNREFUSED: Cloud SQL indisponível')
      }),
    })
    const result = await confirmEmailVerification('raw', { tokenStore, userStore, now: () => NOW })
    expect(result).toEqual({ ok: false, code: 'UNAVAILABLE', message: 'Operação temporariamente indisponível.' })
    // O token só é consumido APÓS o write — write falhou → markUsed não chamado.
    expect(tokenStore.markUsed).not.toHaveBeenCalled()
  })

  it('usuário inexistente (UserStoreError) → INVALID, anti-enumeração, token preservado', async () => {
    const tokenStore = tokenStoreWith({ userId: 'u1', tokenId: 't1' })
    const userStore = userStoreWith({
      markEmailVerified: vi.fn(async () => {
        throw new UserStoreError('Usuário não encontrado.', 'NOT_FOUND')
      }),
    })
    const result = await confirmEmailVerification('raw', { tokenStore, userStore, now: () => NOW })
    expect(result).toEqual({ ok: false, code: 'INVALID', message: 'Link inválido ou expirado.' })
    expect(tokenStore.markUsed).not.toHaveBeenCalled()
  })

  it('sucesso → consome o token (markUsed) só depois do write', async () => {
    const tokenStore = tokenStoreWith({ userId: 'u1', tokenId: 't1' })
    await confirmEmailVerification('raw', { tokenStore, userStore: userStoreWith(), now: () => NOW })
    expect(tokenStore.markUsed).toHaveBeenCalledWith('t1', NOW)
  })
})

describe('confirmPasswordReset', () => {
  it('consome o token, hasheia e atualiza a senha', async () => {
    const userStore = userStoreWith()
    const hash = vi.fn(async () => 'HASH')
    const result = await confirmPasswordReset('raw', 'novaSenha123', {
      tokenStore: tokenStoreWith({ userId: 'u9', tokenId: 't9' }),
      userStore,
      now: () => NOW,
      hash,
    })
    expect(result).toEqual({ ok: true })
    expect(hash).toHaveBeenCalledWith('novaSenha123')
    expect(userStore.updatePassword).toHaveBeenCalledWith('u9', 'HASH')
  })

  it('erro inesperado de infra (DB) → UNAVAILABLE', async () => {
    const userStore = userStoreWith({
      updatePassword: vi.fn(async () => {
        throw new Error('ER_LOCK_WAIT_TIMEOUT: lock timeout no Cloud SQL')
      }),
    })
    const result = await confirmPasswordReset('raw', 'x', {
      tokenStore: tokenStoreWith({ userId: 'u9', tokenId: 't9' }),
      userStore,
      now: () => NOW,
      hash: async () => 'H',
    })
    expect(result.ok).toBe(false)
    expect(result).toMatchObject({ code: 'UNAVAILABLE' })
  })
})
