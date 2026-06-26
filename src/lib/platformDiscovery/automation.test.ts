import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runPlatformDiscoveryAutomation, LOCK_DISCOVERY_RUN } from './automation'
import { acquireLock, __resetLocksForTests } from './lock'
import { InMemoryPlatformAuditStore } from '../platformAudit/store'
import type { ApigeeDiscoveryClient } from './discoveryJob'
import type { ReconcileResult } from '../platformAudit/reconcile'

function client(products: string[]): ApigeeDiscoveryClient {
  return {
    listProducts: async () => products.map((id) => ({ id, displayName: id, environments: [], proxies: [] })),
    listProxies: async () => [],
    listEnvironments: async () => [],
    listDeployments: async () => [],
  }
}

const reconcileStub = async (): Promise<ReconcileResult> => ({
  message: 'ok',
  runId: 'r',
  source: 'cron',
  schemaCreated: false,
  summary: {
    driftAlerts: 0,
    qualityGateAlerts: 0,
    resolvedAlerts: 0,
    activeAlerts: 0,
    versionDiffs: 0,
    credentialSnapshots: 0,
    enforcedUnpublished: 0,
  },
})

describe('runPlatformDiscoveryAutomation', () => {
  beforeEach(() => __resetLocksForTests())
  afterEach(() => __resetLocksForTests())

  it('cria rascunhos só para produtos sem cobertura e reconcilia', async () => {
    const auditStore = new InMemoryPlatformAuditStore()
    const created: string[] = []
    const result = await runPlatformDiscoveryAutomation(
      'cron',
      { createDraftDocs: true },
      {
        client: client(['p1', 'p2']),
        reconcile: reconcileStub,
        listCoveredProductIds: async () => ['p1'],
        createDraftDoc: async (product) => {
          created.push(product.id)
        },
        auditStore,
      },
    )
    expect(result.acquired).toBe(true)
    expect(result.discoveredProducts).toBe(2)
    expect(result.draftsCreated).toBe(1)
    expect(created).toEqual(['p2'])
    const payload = await auditStore.readPayload()
    expect(payload.recentEvents.some((e) => e.eventType === 'discovery')).toBe(true)
  })

  it('createDraftDocs=false não cria rascunhos', async () => {
    const created: string[] = []
    const result = await runPlatformDiscoveryAutomation(
      'cron',
      { createDraftDocs: false },
      {
        client: client(['p1']),
        reconcile: reconcileStub,
        listCoveredProductIds: async () => [],
        createDraftDoc: async (p) => {
          created.push(p.id)
        },
        auditStore: new InMemoryPlatformAuditStore(),
      },
    )
    expect(result.draftsCreated).toBe(0)
    expect(created).toEqual([])
  })

  it('skip quando o run lock já está tomado', async () => {
    const held = acquireLock(LOCK_DISCOVERY_RUN, { ttlMs: 10_000, now: () => 100 })
    expect(held).not.toBeNull()
    const reconcileSpy = vi.fn(reconcileStub)
    const result = await runPlatformDiscoveryAutomation(
      'cron',
      { createDraftDocs: true },
      {
        client: client(['p1']),
        reconcile: reconcileSpy,
        listCoveredProductIds: async () => [],
        createDraftDoc: async () => {},
        auditStore: new InMemoryPlatformAuditStore(),
        now: () => 200,
      },
    )
    expect(result.acquired).toBe(false)
    expect(result.skippedReason).toBe('locked')
    expect(reconcileSpy).not.toHaveBeenCalled()
    held?.release()
  })
})
