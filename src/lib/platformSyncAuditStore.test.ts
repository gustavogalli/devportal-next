import { beforeEach, describe, expect, it } from 'vitest'
import type { PlatformSyncDiscoveryResponse } from './adminService'
import {
  __resetPlatformSyncAuditStoreForTests,
  listPlatformSyncDiscoveryHistory,
  recordPlatformSyncDiscoveryRun,
} from './platformSyncAuditStore'

function discoveryPayload(
  overrides: Partial<PlatformSyncDiscoveryResponse> = {},
): PlatformSyncDiscoveryResponse {
  return {
    generatedAt: '2026-06-17T12:00:00.000Z',
    mode: 'dry_run',
    dryRun: true,
    writable: false,
    sourceChain: ['apigee', 'next-bff', 'next-app'],
    legacyRouteRetired: '/api/react-portal/admin/platform-sync/discovery',
    summary: {
      apiProducts: 2,
      apiProxies: 1,
      openApiSpecs: 1,
      driftFindings: 1,
      plannedActions: 1,
    },
    plannedActions: [
      {
        action: 'review_product_documentation',
        target: 'orphan-product',
        severity: 'high',
        dryRun: true,
        message: 'Sem OpenAPI vinculado.',
      },
    ],
    blockedMutations: [],
    warnings: [],
    ...overrides,
  }
}

describe('platformSyncAuditStore', () => {
  beforeEach(() => {
    __resetPlatformSyncAuditStoreForTests()
  })

  it('registra discovery dry-run com resumo, ator, requestId e durabilidade explicita', async () => {
    const entry = await recordPlatformSyncDiscoveryRun({
      actorId: 'admin-1',
      requestId: 'req-1',
      payload: discoveryPayload(),
    })

    expect(entry).toEqual(
      expect.objectContaining({
        actorId: 'admin-1',
        requestId: 'req-1',
        mode: 'dry_run',
        dryRun: true,
        writable: false,
        durability: 'in_memory_only',
        highestSeverity: 'high',
        summary: expect.objectContaining({
          apiProducts: 2,
          plannedActions: 1,
        }),
      }),
    )
    expect(entry.id).toMatch(/^psync-/)
    expect(typeof entry.createdAt).toBe('string')
  })

  it('lista historico do mais recente para o mais antigo sem armazenar payload completo', async () => {
    await recordPlatformSyncDiscoveryRun({
      actorId: 'admin-1',
      requestId: 'req-1',
      payload: discoveryPayload({ generatedAt: '2026-06-17T12:00:00.000Z' }),
    })
    const second = await recordPlatformSyncDiscoveryRun({
      actorId: 'admin-2',
      requestId: 'req-2',
      payload: discoveryPayload({
        generatedAt: '2026-06-17T12:01:00.000Z',
        plannedActions: [],
        summary: {
          apiProducts: 1,
          apiProxies: 0,
          openApiSpecs: 1,
          driftFindings: 0,
          plannedActions: 0,
        },
      }),
    })

    const history = await listPlatformSyncDiscoveryHistory({ limit: 10 })

    expect(history.durability).toBe('in_memory_only')
    expect(history.items[0]?.id).toBe(second.id)
    expect(history.items).toHaveLength(2)
    expect(history.items[0]).not.toHaveProperty('plannedActions')
    expect(history.items[0]).not.toHaveProperty('blockedMutations')
  })

  it('limita historico para evitar crescimento sem controle em processo long-running', async () => {
    for (let i = 0; i < 25; i += 1) {
      await recordPlatformSyncDiscoveryRun({
        actorId: `admin-${i}`,
        requestId: `req-${i}`,
        payload: discoveryPayload({
          generatedAt: `2026-06-17T12:${String(i).padStart(2, '0')}:00.000Z`,
        }),
      })
    }

    const history = await listPlatformSyncDiscoveryHistory({ limit: 50 })

    expect(history.items).toHaveLength(20)
    expect(history.items[0]?.requestId).toBe('req-24')
    expect(history.items.at(-1)?.requestId).toBe('req-5')
  })
})
