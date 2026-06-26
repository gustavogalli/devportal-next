import { beforeEach, describe, expect, it } from 'vitest'
import {
  getDiscoveryAutomationState,
  getDiscoveryRegistry,
  isPlatformAuditSchemaReady,
  markPlatformAuditSchemaReady,
  saveDiscoveryAutomationState,
  saveDiscoveryRegistry,
  updateDiscoveryAutomationAfterRun,
} from './discoveryState'
import { __setPlatformStateStoreForTests, InMemoryPlatformStateStore } from './store'

beforeEach(() => {
  __setPlatformStateStoreForTests(new InMemoryPlatformStateStore())
})

describe('discovery automation state (#18/#11)', () => {
  it('retorna o default quando não há estado salvo', async () => {
    expect(await getDiscoveryAutomationState()).toEqual({
      enabled: false,
      intervalSeconds: 900,
      lastQueuedAt: null,
      lastRun: null,
    })
  })

  it('faz round-trip e mescla parciais sobre o default', async () => {
    await saveDiscoveryAutomationState({
      enabled: true,
      intervalSeconds: 1800,
      lastQueuedAt: 100,
      lastRun: null,
    })
    expect(await getDiscoveryAutomationState()).toMatchObject({ enabled: true, intervalSeconds: 1800 })
  })

  it('updateDiscoveryAutomationAfterRun grava lastQueuedAt + lastRun preservando config', async () => {
    await saveDiscoveryAutomationState({
      enabled: true,
      intervalSeconds: 1800,
      lastQueuedAt: null,
      lastRun: null,
    })
    const next = await updateDiscoveryAutomationAfterRun({ at: 1234, checksum: 'abc', summary: { a: 1 } })
    expect(next.enabled).toBe(true)
    expect(next.intervalSeconds).toBe(1800)
    expect(next.lastQueuedAt).toBe(1234)
    expect(next.lastRun).toEqual({ at: 1234, checksum: 'abc', summary: { a: 1 } })
    // Persistiu
    expect((await getDiscoveryAutomationState()).lastRun?.at).toBe(1234)
  })
})

describe('discovery registry (#19)', () => {
  it('retorna null quando vazio e round-trip do snapshot', async () => {
    expect(await getDiscoveryRegistry()).toBeNull()
    await saveDiscoveryRegistry({ products: 3, checksum: 'xyz' })
    expect(await getDiscoveryRegistry()).toEqual({ products: 3, checksum: 'xyz' })
  })
})

describe('platform audit schema ready (#24)', () => {
  it('false por padrão; true após marcar', async () => {
    expect(await isPlatformAuditSchemaReady()).toBe(false)
    await markPlatformAuditSchemaReady()
    expect(await isPlatformAuditSchemaReady()).toBe(true)
  })
})
