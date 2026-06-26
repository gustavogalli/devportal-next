import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { __resetLocksForTests, acquireLock, withLock } from './lock'

describe('platformDiscovery lock', () => {
  beforeEach(() => __resetLocksForTests())
  afterEach(() => __resetLocksForTests())

  it('adquire quando livre e bloqueia o segundo pedido', () => {
    const a = acquireLock('run', { ttlMs: 1000, now: () => 100 })
    expect(a).not.toBeNull()
    const b = acquireLock('run', { ttlMs: 1000, now: () => 200 })
    expect(b).toBeNull()
  })

  it('libera e permite readquirir', () => {
    const a = acquireLock('run', { ttlMs: 1000, now: () => 100 })
    a?.release()
    const b = acquireLock('run', { ttlMs: 1000, now: () => 200 })
    expect(b).not.toBeNull()
  })

  it('expira pelo TTL', () => {
    acquireLock('run', { ttlMs: 100, now: () => 100 })
    // 100 + 100 = 200; em 250 já expirou
    const b = acquireLock('run', { ttlMs: 100, now: () => 250 })
    expect(b).not.toBeNull()
  })

  it('release de um lock já readquirido por outro não remove o novo dono', () => {
    const a = acquireLock('run', { ttlMs: 50, now: () => 100 })
    // expira; outro adquire
    const b = acquireLock('run', { ttlMs: 1000, now: () => 200 })
    expect(b).not.toBeNull()
    // release do antigo NÃO deve liberar o lock atual
    a?.release()
    const c = acquireLock('run', { ttlMs: 1000, now: () => 300 })
    expect(c).toBeNull()
  })

  it('withLock roda fn sob lock e libera no final', async () => {
    const r1 = await withLock('run', { ttlMs: 1000, now: () => 100 }, async () => 'ok')
    expect(r1).toEqual({ acquired: true, result: 'ok' })
    // após liberar, adquire de novo
    const r2 = await withLock('run', { ttlMs: 1000, now: () => 200 }, async () => 'again')
    expect(r2).toEqual({ acquired: true, result: 'again' })
  })

  it('withLock retorna acquired:false sem rodar fn quando travado', async () => {
    const held = acquireLock('run', { ttlMs: 10_000, now: () => 100 })
    let ran = false
    const r = await withLock('run', { ttlMs: 1000, now: () => 200 }, async () => {
      ran = true
      return 'x'
    })
    expect(r).toEqual({ acquired: false })
    expect(ran).toBe(false)
    held?.release()
  })

  it('withLock libera mesmo se fn lança', async () => {
    await expect(
      withLock('run', { ttlMs: 1000, now: () => 100 }, async () => {
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    // lock deve ter sido liberado
    expect(acquireLock('run', { ttlMs: 1000, now: () => 200 })).not.toBeNull()
  })
})
