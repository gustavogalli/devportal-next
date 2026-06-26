import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminOverviewContent } from './page'
import { bffJson } from '@/lib/bffClient'
import type { AdminOverviewResponse } from '@/lib/adminService'
import { defaultPartnerAccessConfig } from '@/lib/partnerAccess'

// Phase 3 Wave 12 batch 4 — Admin overview (/admin). Named export *Content
// testado direto (default = <RequireAccess adminOnly>). bffJson admin-gated:
// sem allowUnauthenticated → throw em 401/403 → estado de erro.
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
const mockBffJson = vi.mocked(bffJson)

function makeOverview(
  o: Partial<AdminOverviewResponse> = {},
): AdminOverviewResponse {
  return {
    metrics: {
      apiDocsTotal: 7,
      productsTotal: 6,
      publicProductsTotal: 4,
      contentTotal: null,
      usersTotal: null,
    },
    products: [],
    catalog: [],
    coverage: { totalProducts: 0, coveredProducts: 0, uncoveredProducts: [], coverageRatio: 0 },
    partnerAccess: defaultPartnerAccessConfig(),
    partnerAccessNote: 'nota',
    sections: [],
    contentTypes: [],
    enabledModules: { source: 'node-bff', note: '', capabilities: [] },
    ...o,
  }
}

describe('Admin overview (/admin) content', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('chama o BFF do overview admin', async () => {
    mockBffJson.mockResolvedValue(makeOverview())
    render(await AdminOverviewContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/overview')
  })

  it('BFF falha → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('403'))
    render(await AdminOverviewContent())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('renderiza as métricas', async () => {
    mockBffJson.mockResolvedValue(
      makeOverview({
        metrics: {
          apiDocsTotal: 9,
          productsTotal: 5,
          publicProductsTotal: 3,
          contentTotal: null,
          usersTotal: null,
        },
      }),
    )
    render(await AdminOverviewContent())
    expect(screen.getByRole('heading', { level: 2, name: '9' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '5' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '3' })).toBeInTheDocument()
  })

  it('métrica zero é renderizada (não some)', async () => {
    mockBffJson.mockResolvedValue(
      makeOverview({
        metrics: {
          apiDocsTotal: 0,
          productsTotal: 0,
          publicProductsTotal: 0,
          contentTotal: null,
          usersTotal: null,
        },
      }),
    )
    render(await AdminOverviewContent())
    expect(
      screen.getAllByRole('heading', { level: 2, name: '0' }).length,
    ).toBeGreaterThanOrEqual(3)
  })

  it('linka para catálogo admin e partner-access', async () => {
    mockBffJson.mockResolvedValue(makeOverview())
    render(await AdminOverviewContent())
    expect(
      screen.getByRole('link', { name: /cat[áa]logo/i }),
    ).toHaveAttribute('href', '/admin/catalog')
    expect(
      screen.getByRole('link', { name: /acesso de parceiro/i }),
    ).toHaveAttribute('href', '/admin/partner-access')
  })
})
