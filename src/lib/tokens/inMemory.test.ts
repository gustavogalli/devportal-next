import { beforeEach, describe, expect, it } from 'vitest'
import { InMemoryTokenStore } from './inMemory'

describe('InMemoryTokenStore (Wave 11.1.1)', () => {
  let store: InMemoryTokenStore
  const now = new Date('2026-06-16T12:00:00Z')
  const future = new Date('2026-06-16T13:00:00Z') // +1h
  const past = new Date('2026-06-16T11:00:00Z') // -1h

  beforeEach(() => {
    store = new InMemoryTokenStore()
  })

  it('insert + findValid retorna tokenId + userId quando válido', async () => {
    const inserted = await store.insert({
      userId: 'user-1',
      purpose: 'email_verify',
      tokenHash: 'abc',
      expiresAt: future,
    })
    expect(inserted.tokenId).toMatch(/./)

    const found = await store.findValid({
      purpose: 'email_verify',
      tokenHash: 'abc',
      now,
    })
    expect(found).toEqual({ tokenId: inserted.tokenId, userId: 'user-1' })
  })

  it('findValid retorna null quando token não existe', async () => {
    const r = await store.findValid({
      purpose: 'email_verify',
      tokenHash: 'inexistente',
      now,
    })
    expect(r).toBeNull()
  })

  it('findValid retorna null quando expirado', async () => {
    await store.insert({
      userId: 'user-1',
      purpose: 'email_verify',
      tokenHash: 'abc',
      expiresAt: past, // expirou
    })
    const r = await store.findValid({
      purpose: 'email_verify',
      tokenHash: 'abc',
      now,
    })
    expect(r).toBeNull()
  })

  it('findValid retorna null quando token já foi usado', async () => {
    const { tokenId } = await store.insert({
      userId: 'user-1',
      purpose: 'email_verify',
      tokenHash: 'abc',
      expiresAt: future,
    })
    await store.markUsed(tokenId, now)
    const r = await store.findValid({
      purpose: 'email_verify',
      tokenHash: 'abc',
      now,
    })
    expect(r).toBeNull()
  })

  it('findValid distingue purpose — hash igual mas purpose diferente NÃO bate', async () => {
    await store.insert({
      userId: 'user-1',
      purpose: 'email_verify',
      tokenHash: 'abc',
      expiresAt: future,
    })
    const r = await store.findValid({
      purpose: 'password_reset',
      tokenHash: 'abc',
      now,
    })
    expect(r).toBeNull()
  })

  it('markUsed retorna true no primeiro consumer, false em replays subsequentes', async () => {
    const { tokenId } = await store.insert({
      userId: 'user-1',
      purpose: 'email_verify',
      tokenHash: 'abc',
      expiresAt: future,
    })
    const first = await store.markUsed(tokenId, now)
    const second = await store.markUsed(tokenId, now)
    expect(first).toBe(true)
    expect(second).toBe(false)
  })

  it('markUsed em tokenId inexistente retorna false', async () => {
    const r = await store.markUsed('inexistente', now)
    expect(r).toBe(false)
  })

  it('deleteExpired remove apenas tokens com expiresAt < now', async () => {
    await store.insert({
      userId: 'u1',
      purpose: 'email_verify',
      tokenHash: 'a',
      expiresAt: past,
    })
    await store.insert({
      userId: 'u2',
      purpose: 'email_verify',
      tokenHash: 'b',
      expiresAt: past,
    })
    await store.insert({
      userId: 'u3',
      purpose: 'email_verify',
      tokenHash: 'c',
      expiresAt: future,
    })
    const removed = await store.deleteExpired(now)
    expect(removed).toBe(2)

    // 'c' deve continuar válido
    const stillThere = await store.findValid({
      purpose: 'email_verify',
      tokenHash: 'c',
      now,
    })
    expect(stillThere?.userId).toBe('u3')
  })

  it('multiple tokens por user — findValid retorna o que bate por hash', async () => {
    await store.insert({
      userId: 'u1',
      purpose: 'password_reset',
      tokenHash: 'aaa',
      expiresAt: future,
    })
    await store.insert({
      userId: 'u1',
      purpose: 'password_reset',
      tokenHash: 'bbb',
      expiresAt: future,
    })
    const r = await store.findValid({
      purpose: 'password_reset',
      tokenHash: 'bbb',
      now,
    })
    expect(r?.userId).toBe('u1')
  })

  it('reset() limpa todos os tokens (test helper)', async () => {
    await store.insert({
      userId: 'u1',
      purpose: 'email_verify',
      tokenHash: 'a',
      expiresAt: future,
    })
    store.reset()
    const r = await store.findValid({
      purpose: 'email_verify',
      tokenHash: 'a',
      now,
    })
    expect(r).toBeNull()
  })
})
