import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProductsPage from './page'
import { bffJson } from '@/lib/bffClient'
import type { Product, ProductsResponse } from '@/lib/productsService'
import type { PublicAccessPayload } from '@/lib/partnerAccess'

// Phase 3 Wave 12 batch 3 — Products. Async server component → bffJson(products).
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
const mockBffJson = vi.mocked(bffJson)

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'resultados-product',
    label: 'Resultados',
    description: 'Product de resultados FHIR.',
    approvalType: 'auto',
    access: 'public',
    environment: 'HML',
    status: 'published',
    owner: 'Portal DASA',
    updatedAt: '2026-06-16T00:00:00Z',
    linkedApis: ['vinc-fhir-delivery'],
    policies: [],
    quotas: [],
    ...overrides,
  }
}

function makePolicy(overrides: Partial<PublicAccessPayload> = {}): PublicAccessPayload {
  return {
    enabled: true,
    approvalEnabled: true,
    emailNotificationsReady: false,
    fallbackMode: 'deny',
    bypass: false,
    domain: '',
    partnerLabel: '',
    group: '',
    matchedRules: [],
    allowedProducts: [],
    allowedApiSlugs: [],
    message: '',
    ...overrides,
  }
}

function makeResponse(
  items: Product[],
  policy: Partial<PublicAccessPayload> = {},
): ProductsResponse {
  return { items, accessPolicy: makePolicy(policy) }
}

describe('Products page (/products)', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('não autenticado (BFF null) → CTA de login', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await ProductsPage())
    expect(screen.getByRole('link', { name: /entrar/i })).toHaveAttribute(
      'href',
      '/signin',
    )
  })

  it('chama o BFF com allowUnauthenticated', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await ProductsPage())
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/products',
      expect.objectContaining({ allowUnauthenticated: true }),
    )
  })

  it('BFF falha → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('boom'))
    render(await ProductsPage())
    expect(screen.getByText(/indispon[íi]ve/i)).toBeInTheDocument()
  })

  it('sem itens → estado vazio', async () => {
    mockBffJson.mockResolvedValue(makeResponse([]))
    render(await ProductsPage())
    expect(screen.getByText(/nenhum product/i)).toBeInTheDocument()
  })

  it('lista os products', async () => {
    mockBffJson.mockResolvedValue(
      makeResponse([
        makeProduct(),
        makeProduct({ id: 'agendamento-product', label: 'Agendamento' }),
      ]),
    )
    render(await ProductsPage())
    expect(
      screen.getByRole('heading', { level: 2, name: 'Resultados' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Agendamento' }),
    ).toBeInTheDocument()
    // Cada card linka para o detalhe do product (aria-label escopado por id).
    expect(
      screen.getByRole('link', {
        name: /ver detalhes do product resultados-product/i,
      }),
    ).toHaveAttribute('href', '/products/resultados-product')
    expect(
      screen.getByRole('link', {
        name: /ver detalhes do product agendamento-product/i,
      }),
    ).toHaveAttribute('href', '/products/agendamento-product')
  })

  it('ARIA-AMBIGUITY: badge de acesso tem aria-label único por product', async () => {
    mockBffJson.mockResolvedValue(
      makeResponse([
        makeProduct({ id: 'p1', label: 'Mesmo nome' }),
        makeProduct({ id: 'p2', label: 'Mesmo nome' }),
        makeProduct({ id: 'p3', label: 'Mesmo nome' }),
      ]),
    )
    render(await ProductsPage())
    // getByLabelText lança se houver ambiguidade — prova de unicidade.
    expect(screen.getByLabelText('Nível de acesso · p1')).toBeInTheDocument()
    expect(screen.getByLabelText('Nível de acesso · p2')).toBeInTheDocument()
    expect(screen.getByLabelText('Nível de acesso · p3')).toBeInTheDocument()
  })

  it('ACCESS-POLICY: enabled=false → banner de bypass', async () => {
    mockBffJson.mockResolvedValue(makeResponse([makeProduct()], { enabled: false }))
    render(await ProductsPage())
    expect(screen.getByText(/filtro de acesso por parceiro desativado/i)).toBeInTheDocument()
  })

  it('ACCESS-POLICY: enabled=true → sem banner de bypass', async () => {
    mockBffJson.mockResolvedValue(makeResponse([makeProduct()], { enabled: true }))
    render(await ProductsPage())
    expect(screen.queryByText(/filtro de acesso por parceiro desativado/i)).toBeNull()
  })

  it('ACCESS-POLICY: enabled undefined → banner silenciado (não infere)', async () => {
    const res = makeResponse([makeProduct()])
    delete (res.accessPolicy as { enabled?: boolean }).enabled
    mockBffJson.mockResolvedValue(res)
    render(await ProductsPage())
    expect(screen.queryByText(/filtro de acesso por parceiro desativado/i)).toBeNull()
  })
})
