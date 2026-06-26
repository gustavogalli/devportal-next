import { describe, expect, it } from 'vitest'
import { InMemoryOperationSnapshotStore } from './operationSnapshotStore'
import { InMemoryPlatformAuditStore } from './store'
import { reconcileVersionDiffs, type ApiOperationsInput } from './versionDiff'

function ops(...defs: Array<[string, string, string]>): ApiOperationsInput['operations'] {
  return defs.map(([method, path, operationId]) => ({ method, path, operationId }))
}

describe('reconcileVersionDiffs', () => {
  it('na primeira passagem, registra um diff só-added e grava o snapshot', async () => {
    const auditStore = new InMemoryPlatformAuditStore()
    const operationStore = new InMemoryOperationSnapshotStore()
    const apis: ApiOperationsInput[] = [
      { slug: 'api-a', title: 'API A', version: '1', operations: ops(['get', '/x', 'getX']) },
    ]
    const summary = await reconcileVersionDiffs('cron', {
      auditStore,
      operationStore,
      loadApiOperations: async () => apis,
    })
    expect(summary).toEqual({ apisScanned: 1, versionDiffs: 1 })
    const payload = await auditStore.readPayload()
    expect(payload.versionDiffs).toHaveLength(1)
    expect(payload.versionDiffs[0]).toMatchObject({
      apiSlug: 'api-a',
      addedCount: 1,
      removedCount: 0,
      changedCount: 0,
      previousChecksum: null,
    })
    expect(await operationStore.getOperationSnapshot('api-a')).not.toBeNull()
  })

  it('não registra diff quando o conjunto de operações é idêntico (idempotência)', async () => {
    const auditStore = new InMemoryPlatformAuditStore()
    const operationStore = new InMemoryOperationSnapshotStore()
    const apis: ApiOperationsInput[] = [
      { slug: 'api-a', title: 'API A', version: '1', operations: ops(['get', '/x', 'getX']) },
    ]
    const loadApiOperations = async () => apis
    await reconcileVersionDiffs('cron', { auditStore, operationStore, loadApiOperations })
    const second = await reconcileVersionDiffs('cron', { auditStore, operationStore, loadApiOperations })
    expect(second.versionDiffs).toBe(0)
    expect((await auditStore.readPayload()).versionDiffs).toHaveLength(1)
  })

  it('detecta added/removed/changed entre passagens', async () => {
    const auditStore = new InMemoryPlatformAuditStore()
    const operationStore = new InMemoryOperationSnapshotStore()
    let current: ApiOperationsInput[] = [
      { slug: 'api-a', title: 'API A', version: '1', operations: ops(['get', '/x', 'getX'], ['get', '/y', 'getY']) },
    ]
    const loadApiOperations = async () => current
    await reconcileVersionDiffs('cron', { auditStore, operationStore, loadApiOperations })

    // getX removido, getZ adicionado, getY alterado (path muda → checksum muda)
    current = [
      {
        slug: 'api-a',
        title: 'API A',
        version: '2',
        operations: [
          { method: 'get', path: '/y2', operationId: 'getY' },
          { method: 'get', path: '/z', operationId: 'getZ' },
        ],
      },
    ]
    const summary = await reconcileVersionDiffs('cron', { auditStore, operationStore, loadApiOperations })
    expect(summary.versionDiffs).toBe(1)
    const diffs = (await auditStore.readPayload()).versionDiffs
    const last = diffs[diffs.length - 1]
    expect(last).toMatchObject({ addedCount: 1, removedCount: 1, changedCount: 1, version: '2' })
    expect(last?.previousChecksum).not.toBeNull()
  })
})
