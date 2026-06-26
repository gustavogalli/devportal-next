import { describe, expect, it, vi } from 'vitest'
import { runApigeeDiscoveryJob, type ApigeeDiscoveryClient } from './discoveryJob'

function clientFrom(overrides: Partial<ApigeeDiscoveryClient> = {}): ApigeeDiscoveryClient {
  return {
    listProducts: async () => [
      { id: 'p1', displayName: 'P1', environments: ['hml'], proxies: ['proxy1'] },
    ],
    listProxies: async () => ['proxy1', 'proxy2'],
    listEnvironments: async () => ['hml'],
    listDeployments: async () => [{ proxy: 'proxy1', environment: 'hml', revision: '3' }],
    ...overrides,
  }
}

describe('runApigeeDiscoveryJob', () => {
  it('agrega produtos/proxies/environments/deployments + counts + checksum estável', async () => {
    const snap = await runApigeeDiscoveryJob({ client: clientFrom(), generatedAt: '2026-06-24T00:00:00.000Z' })
    expect(snap.counts).toEqual({ products: 1, proxies: 2, environments: 1, deployments: 1 })
    expect(snap.products[0]?.id).toBe('p1')
    expect(snap.generatedAt).toBe('2026-06-24T00:00:00.000Z')
    const snap2 = await runApigeeDiscoveryJob({ client: clientFrom(), generatedAt: '2026-06-24T00:00:00.000Z' })
    expect(snap2.checksum).toBe(snap.checksum)
  })

  it('checksum muda quando o inventário muda', async () => {
    const a = await runApigeeDiscoveryJob({ client: clientFrom() })
    const b = await runApigeeDiscoveryJob({
      client: clientFrom({ listProxies: async () => ['proxy1', 'proxy2', 'proxy3'] }),
    })
    expect(a.checksum).not.toBe(b.checksum)
  })

  it('degrada graceful quando uma leitura falha (fallback [])', async () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const snap = await runApigeeDiscoveryJob({
      client: clientFrom({
        listDeployments: async () => {
          throw new Error('403 forbidden')
        },
      }),
    })
    expect(snap.deployments).toEqual([])
    expect(snap.counts.deployments).toBe(0)
    // os demais continuam
    expect(snap.counts.products).toBe(1)
    consoleSpy.mockRestore()
  })
})
