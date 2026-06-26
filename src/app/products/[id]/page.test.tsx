import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProductDetailPage, { generateMetadata } from './page'
import { bffJson, BffApiError } from '@/lib/bffClient'
import { notFound } from 'next/navigation'
import type { Product, ProductsResponse } from '@/lib/productsService'
import type { PublicAccessPayload } from '@/lib/partnerAccess'

// Detalhe de API Product (/products/[id]). Mantém BffApiError real (instanceof
// não é usado aqui, mas espelha o harness do detalhe de catálogo) e mocka só
// bffJson + notFound.
vi.mock('@/lib/bffClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/bffClient')>()
  return { ...actual, bffJson: vi.fn() }
})
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))

const mockBffJson = vi.mocked(bffJson)
const mockNotFound = vi.mocked(notFound)

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'resultados-product',
    label: 'Resultados Product',
    description: 'Entrega de resultados clínicos.',
    approvalType: 'auto',
    access: 'public',
    environment: 'hml',
    status: 'active',
    owner: 'time-resultados',
    updatedAt: '2026-06-16T00:00:00Z',
    linkedApis: ['vinc-fhir-delivery'],
    policies: ['quota', 'oauth'],
    quotas: ['1000/min'],
    ...overrides,
  }
}

const accessPolicy: PublicAccessPayload = {
  enabled: true,
  approvalEnabled: false,
  emailNotificationsReady: false,
  fallbackMode: 'deny',
  bypass: false,
  domain: 'dasa.com.br',
  partnerLabel: 'DASA',
  group: 'default',
  matchedRules: [],
  allowedProducts: ['resultados-product'],
  allowedApiSlugs: [],
  message: '',
}

function makeResponse(items: Product[]): ProductsResponse {
  return { items, accessPolicy }
}

const params = (id: string) => Promise.resolve({ id })

describe('Product detail page (/products/[id])', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
    mockNotFound.mockClear()
  })

  it('id inválido → notFound sem chamar o BFF', async () => {
    await expect(
      ProductDetailPage({ params: params('bad/../id!!') }),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
    expect(mockBffJson).not.toHaveBeenCalled()
  })

  it('não autenticado (BFF retorna null) → CTA de login', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await ProductDetailPage({ params: params('resultados-product') }))
    expect(screen.getByRole('link', { name: /entrar/i })).toHaveAttribute(
      'href',
      '/signin',
    )
  })

  it('erro no BFF → estado de erro (NÃO notFound)', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('boom', 502, null))
    render(await ProductDetailPage({ params: params('resultados-product') }))
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
    expect(mockNotFound).not.toHaveBeenCalled()
  })

  it('product ausente na lista liberada → notFound', async () => {
    mockBffJson.mockResolvedValue(makeResponse([makeProduct({ id: 'outro' })]))
    await expect(
      ProductDetailPage({ params: params('resultados-product') }),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
  })

  it('product OK → título, descrição, metadados ricos, voltar e CTA criar app', async () => {
    mockBffJson.mockResolvedValue(makeResponse([makeProduct()]))
    render(await ProductDetailPage({ params: params('resultados-product') }))
    expect(
      screen.getByRole('heading', { level: 1, name: /Resultados Product/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Entrega de resultados/i)).toBeInTheDocument()
    expect(screen.getByText('time-resultados')).toBeInTheDocument()
    expect(screen.getByText('vinc-fhir-delivery')).toBeInTheDocument()
    expect(screen.getByText('1000/min')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /voltar aos products/i }),
    ).toHaveAttribute('href', '/products')
    expect(
      screen.getByRole('link', { name: /criar.*aplica/i }),
    ).toHaveAttribute('href', '/apps')
  })

  it('chama o BFF (lista liberada) com allowUnauthenticated', async () => {
    mockBffJson.mockResolvedValue(makeResponse([makeProduct()]))
    await ProductDetailPage({ params: params('resultados-product') })
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/products',
      expect.objectContaining({ allowUnauthenticated: true }),
    )
  })

  it('generateMetadata usa o id e protege id inválido', async () => {
    const ok = await generateMetadata({ params: params('resultados-product') })
    expect(ok.title).toMatch(/resultados-product/i)
    const bad = await generateMetadata({ params: params('BAD !!/x') })
    expect(bad.title).toMatch(/não encontrado/i)
  })
})
