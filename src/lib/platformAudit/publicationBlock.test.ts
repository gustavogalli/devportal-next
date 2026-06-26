import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiDocsStoreError } from '../apiDocsStore'
import { persistPublicationBlockIfQualityGate } from './publicationBlock'
import {
  InMemoryPlatformAuditStore,
  __setPlatformAuditStoreForTests,
  type PlatformAuditStore,
} from './store'
import { getPlatformAuditPayload } from './reconcile'

describe('persistPublicationBlockIfQualityGate', () => {
  let store: InMemoryPlatformAuditStore

  beforeEach(() => {
    store = new InMemoryPlatformAuditStore()
    __setPlatformAuditStoreForTests(store)
  })
  afterEach(() => {
    __setPlatformAuditStoreForTests(null)
  })

  it('persiste alerta quando é bloqueio de quality gate (422)', async () => {
    await persistPublicationBlockIfQualityGate(
      new ApiDocsStoreError('Quality gate de publicacao falhou.', 422, { spec: 'faltam servers' }),
      { subjectId: 'pets-api', title: 'Pets API' },
    )
    const payload = await getPlatformAuditPayload({ store })
    expect(payload.activeAlerts).toHaveLength(1)
    expect(payload.activeAlerts[0]?.alertKey).toBe('qgate_publish_block:pets-api')
    expect(payload.recentEvents[0]?.eventType).toBe('publish_blocked')
  })

  it('ignora erro 422 de validação comum (não-quality-gate)', async () => {
    await persistPublicationBlockIfQualityGate(
      new ApiDocsStoreError('Slug ja existe.', 409, { slug: 'duplicado' }),
      { subjectId: 'x', title: 'X' },
    )
    expect((await getPlatformAuditPayload({ store })).activeAlerts).toHaveLength(0)
  })

  it('ignora erro que não é ApiDocsStoreError', async () => {
    await persistPublicationBlockIfQualityGate(new Error('boom'), { subjectId: 'x', title: 'X' })
    expect((await getPlatformAuditPayload({ store })).activeAlerts).toHaveLength(0)
  })

  it('subjectId vazio cai no fallback "(novo)"', async () => {
    await persistPublicationBlockIfQualityGate(
      new ApiDocsStoreError('Quality gate OpenAPI falhou.', 422, { openapi: 'spec inválida' }),
      { subjectId: '', title: 'Sem slug' },
    )
    const payload = await getPlatformAuditPayload({ store })
    expect(payload.activeAlerts[0]?.alertKey).toBe('qgate_publish_block:(novo)')
  })

  it('fail-soft: erro do store não propaga', async () => {
    const throwingStore: PlatformAuditStore = {
      ...store,
      ensureSchema: async () => {
        throw new Error('db down')
      },
      syncActiveAlert: store.syncActiveAlert.bind(store),
      insertEvent: store.insertEvent.bind(store),
      resolveAlertsExcept: store.resolveAlertsExcept.bind(store),
      persistVersionDiff: store.persistVersionDiff.bind(store),
      persistCredentialSnapshot: store.persistCredentialSnapshot.bind(store),
      readPayload: store.readPayload.bind(store),
    }
    __setPlatformAuditStoreForTests(throwingStore)
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(
      persistPublicationBlockIfQualityGate(
        new ApiDocsStoreError('Quality gate de publicacao falhou.', 422, { spec: 'x' }),
        { subjectId: 'a', title: 'A' },
      ),
    ).resolves.toBeUndefined()
    consoleSpy.mockRestore()
  })
})
