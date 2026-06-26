import { describe, expect, it } from 'vitest'
import { InMemoryPlatformAuditStore, stableChecksum } from './store'

function clockFrom(start: number): () => number {
  let t = start
  return () => t++
}

describe('platformAudit InMemory store', () => {
  it('stableChecksum é determinístico e sensível a mudança', () => {
    expect(stableChecksum({ a: 1 })).toBe(stableChecksum({ a: 1 }))
    expect(stableChecksum({ a: 1 })).not.toBe(stableChecksum({ a: 2 }))
  })

  it('insertEvent acumula e readPayload devolve em ordem reversa (mais recente primeiro)', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    await store.insertEvent({ source: 'admin', eventType: 'reconcile', severity: 'low', subjectType: 'platform', subjectId: '1', checksum: 'a' })
    await store.insertEvent({ source: 'admin', eventType: 'reconcile', severity: 'low', subjectType: 'platform', subjectId: '2', checksum: 'b' })
    const payload = await store.readPayload()
    expect(payload.recentEvents.map((e) => e.subjectId)).toEqual(['2', '1'])
  })

  it('syncActiveAlert faz upsert preservando firstSeen e atualizando lastSeen', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    const first = await store.syncActiveAlert({ alertKey: 'k1', source: 'admin', severity: 'high', type: 'drift', subjectType: 'product', subjectId: 'p1', message: 'm1' })
    const second = await store.syncActiveAlert({ alertKey: 'k1', source: 'admin', severity: 'medium', type: 'drift', subjectType: 'product', subjectId: 'p1', message: 'm2' })
    expect(second.firstSeen).toBe(first.firstSeen)
    expect(second.lastSeen).toBeGreaterThan(first.lastSeen)
    expect(second.severity).toBe('medium')
    const payload = await store.readPayload()
    expect(payload.activeAlerts).toHaveLength(1)
  })

  it('resolveAlertsExcept resolve apenas os que saíram do conjunto ativo', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    await store.syncActiveAlert({ alertKey: 'k1', source: 'admin', severity: 'high', type: 'drift', subjectType: 'product', subjectId: 'p1', message: 'm' })
    await store.syncActiveAlert({ alertKey: 'k2', source: 'admin', severity: 'low', type: 'drift', subjectType: 'product', subjectId: 'p2', message: 'm' })
    const resolved = await store.resolveAlertsExcept(['k1'])
    expect(resolved).toBe(1)
    const payload = await store.readPayload()
    expect(payload.activeAlerts.map((a) => a.alertKey)).toEqual(['k1'])
  })

  it('resolveAlertsExcept([]) resolve todos os ativos', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    await store.syncActiveAlert({ alertKey: 'k1', source: 'admin', severity: 'high', type: 'drift', subjectType: 'product', subjectId: 'p1', message: 'm' })
    expect(await store.resolveAlertsExcept([])).toBe(1)
    expect((await store.readPayload()).activeAlerts).toHaveLength(0)
  })

  it('persistCredentialSnapshot faz upsert por consumerKeyHash preservando firstDetected', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    const first = await store.persistCredentialSnapshot({ consumerKeyHash: 'h1', payloadChecksum: 'c1', source: 'admin', appId: 'a', appName: 'A', developerId: 'd', status: 'approved', expiresAt: null })
    const second = await store.persistCredentialSnapshot({ consumerKeyHash: 'h1', payloadChecksum: 'c2', source: 'admin', appId: 'a', appName: 'A', developerId: 'd', status: 'revoked', expiresAt: 123 })
    expect(second.firstDetected).toBe(first.firstDetected)
    expect(second.lastDetected).toBeGreaterThan(first.lastDetected)
    expect(second.status).toBe('revoked')
    expect((await store.readPayload()).credentialSnapshots).toHaveLength(1)
  })

  it('persistVersionDiff acumula diffs', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    await store.persistVersionDiff({ source: 'admin', apiSlug: 's', apiTitle: 'T', version: '1', previousChecksum: null, currentChecksum: 'x', addedCount: 1, removedCount: 0, changedCount: 0 })
    expect((await store.readPayload()).versionDiffs).toHaveLength(1)
  })

  it('readPayload de store vazio devolve listas vazias com status configured', async () => {
    const payload = await new InMemoryPlatformAuditStore().readPayload()
    expect(payload).toEqual({
      status: 'configured',
      activeAlerts: [],
      versionDiffs: [],
      credentialSnapshots: [],
      recentEvents: [],
    })
  })
})
