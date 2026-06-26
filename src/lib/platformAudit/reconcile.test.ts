import { describe, expect, it } from 'vitest'
import { InMemoryPlatformAuditStore } from './store'
import {
  getPlatformAuditPayload,
  recordQualityGatePublicationBlock,
  reconcilePlatformAudit,
} from './reconcile'
import type { PlatformSyncResponse } from '../adminService'

function snapshot(
  findings: PlatformSyncResponse['drift']['findings'],
  qualityApis: PlatformSyncResponse['qualityGates']['apis'],
): PlatformSyncResponse {
  const blocking = qualityApis.filter((a) => a.status === 'fail').length
  return {
    drift: {
      status: findings.length ? 'attention' : 'clean',
      summary: { high: 0, medium: 0, low: 0 },
      findings,
    },
    qualityGates: { status: blocking ? 'fail' : 'pass', blocking, apis: qualityApis },
  } as PlatformSyncResponse
}

function clockFrom(start: number): () => number {
  let t = start
  return () => t++
}

describe('reconcilePlatformAudit', () => {
  it('cria alertas de drift + quality gate e devolve summary', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    const result = await reconcilePlatformAudit('admin', {
      store,
      loadSnapshot: async () =>
        snapshot(
          [{ type: 'product_without_documentation', severity: 'high', subject: 'p1', message: 'm' }],
          [{ slug: 's1', title: 'S1', status: 'fail', score: 0, failedRequired: 2 }],
        ),
    })
    expect(result.summary.driftAlerts).toBe(1)
    expect(result.summary.qualityGateAlerts).toBe(1)
    expect(result.summary.activeAlerts).toBe(2)
    expect(result.runId).toMatch(/[0-9a-f-]{36}/)

    const payload = await getPlatformAuditPayload({ store })
    expect(payload.activeAlerts.map((a) => a.alertKey).sort()).toEqual(['drift:product_without_documentation:p1', 'qgate:s1'])
    expect(payload.recentEvents.some((e) => e.eventType === 'reconcile')).toBe(true)
  })

  it('resolve alertas que desaparecem entre runs (idempotência por alertKey)', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    await reconcilePlatformAudit('admin', {
      store,
      loadSnapshot: async () =>
        snapshot(
          [
            { type: 'product_without_documentation', severity: 'high', subject: 'p1', message: 'm' },
            { type: 'openapi_without_product', severity: 'medium', subject: 's2', message: 'm' },
          ],
          [],
        ),
    })
    // segundo run: p1 sumiu, só s2 persiste
    const result = await reconcilePlatformAudit('admin', {
      store,
      loadSnapshot: async () =>
        snapshot([{ type: 'openapi_without_product', severity: 'medium', subject: 's2', message: 'm' }], []),
    })
    expect(result.summary.resolvedAlerts).toBe(1)
    expect(result.summary.activeAlerts).toBe(1)
    const payload = await getPlatformAuditPayload({ store })
    expect(payload.activeAlerts).toHaveLength(1)
    expect(payload.activeAlerts[0]?.alertKey).toBe('drift:openapi_without_product:s2')
  })

  it('snapshot limpo → 0 alertas, evento de severidade low', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    const result = await reconcilePlatformAudit('cron', {
      store,
      loadSnapshot: async () => snapshot([], []),
    })
    expect(result.summary.activeAlerts).toBe(0)
    const payload = await getPlatformAuditPayload({ store })
    expect(payload.recentEvents[0]?.severity).toBe('low')
  })

  it('recordQualityGatePublicationBlock persiste alerta + evento', async () => {
    const store = new InMemoryPlatformAuditStore({ now: clockFrom(100) })
    await recordQualityGatePublicationBlock({ subjectId: '47', title: 'Vinc', failedRequired: 3 }, { store })
    const payload = await getPlatformAuditPayload({ store })
    expect(payload.activeAlerts[0]?.alertKey).toBe('qgate_publish_block:47')
    expect(payload.activeAlerts[0]?.severity).toBe('high')
    expect(payload.recentEvents[0]?.eventType).toBe('publish_blocked')
  })
})
