import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminPlatformSyncContent } from './page'
import { bffJson } from '@/lib/bffClient'
import type { PlatformSyncResponse } from '@/lib/adminService'

vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
const mockBffJson = vi.mocked(bffJson)

// A página só lê metrics/drift/qualityGates/audit — fixture focada nesses campos.
function makeSync(o: Partial<PlatformSyncResponse> = {}): PlatformSyncResponse {
  return {
    metrics: {
      apiProducts: 3,
      apiProxies: 2,
      openApiSpecs: 1,
      environments: 1,
      developers: 5,
      apps: 4,
      credentials: 6,
      versions: 2,
      driftFindings: 1,
      qualityGateFailures: 1,
      sandboxDestinations: 0,
      apigeeDiscoveryProducts: 0,
      apigeeDiscoveryProxies: 0,
      apigeeDiscoveryDeployments: 0,
    },
    drift: {
      status: 'attention',
      summary: { high: 1, medium: 0, low: 0 },
      findings: [{ type: 'orphan_product', severity: 'high', subject: 'p1', message: 'Produto sem doc.' }],
    },
    qualityGates: {
      status: 'fail',
      blocking: 1,
      apis: [{ slug: 'api-x', title: 'API X', status: 'fail', score: 50, failedRequired: 2 }],
    },
    audit: { status: 'configured', activeAlerts: [], versionDiffs: [], credentialSnapshots: [] },
    ...o,
  } as unknown as PlatformSyncResponse
}

describe('Admin platform-sync (/admin/platform-sync) content', () => {
  beforeEach(() => mockBffJson.mockReset())

  it('consome o BFF de platform-sync', async () => {
    mockBffJson.mockResolvedValueOnce(makeSync())
    render(await AdminPlatformSyncContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/platform-sync')
  })

  it('renderiza métricas, drift, quality gate e auditoria', async () => {
    mockBffJson.mockResolvedValueOnce(makeSync())
    render(await AdminPlatformSyncContent())
    expect(screen.getByText('Platform Sync')).toBeInTheDocument()
    expect(screen.getByText('Produto sem doc.')).toBeInTheDocument()
    expect(screen.getByText('API X')).toBeInTheDocument()
    expect(screen.getByText(/1 bloqueando/)).toBeInTheDocument()
  })

  it('estado limpo: sem drift e gates passando', async () => {
    mockBffJson.mockResolvedValueOnce(
      makeSync({
        drift: { status: 'clean', summary: { high: 0, medium: 0, low: 0 }, findings: [] },
        qualityGates: { status: 'pass', blocking: 0, apis: [] },
      }),
    )
    render(await AdminPlatformSyncContent())
    expect(screen.getByText('Nenhum drift entre o registry e o catálogo.')).toBeInTheDocument()
    expect(screen.getByText('Nenhuma API publicada reprova os requisitos obrigatórios.')).toBeInTheDocument()
  })

  it('mostra painel de erro quando o BFF falha', async () => {
    mockBffJson.mockRejectedValueOnce(new Error('500'))
    render(await AdminPlatformSyncContent())
    expect(screen.getByText('Platform Sync indisponível')).toBeInTheDocument()
  })
})
