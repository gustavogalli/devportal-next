import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ApisPage, { metadata } from './page'
import { bffJson } from '@/lib/bffClient'
import type { CatalogItem, CatalogResponse } from '@/lib/catalogService'

// Phase 3 Wave 12 batch 2 (re)entregue 2026-06-19 — Catalog list. Async server
// component → bffJson('/api/portal/catalog', { allowUnauthenticated: true }).
// Estados: não-autenticado (null → CTA login) / erro / vazio / grid.
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))

const mockBffJson = vi.mocked(bffJson)

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: '47',
    slug: 'vinc-fhir-delivery',
    title: 'VINC FHIR Delivery',
    summary: 'Entrega de resultados FHIR.',
    apiProducts: ['resultados-product'],
    categories: ['Resultados'],
    updatedAt: '2026-06-16T00:00:00Z',
    alias: '/vinc-fhir-delivery',
    specUrl: null,
    imageUrl: null,
    ...overrides,
  }
}

function makeResponse(items: CatalogItem[]): CatalogResponse {
  return { items, accessPolicy: {} as CatalogResponse['accessPolicy'] }
}

describe('Apis catalog page', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('quando não autenticado (BFF retorna null) mostra CTA de login', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await ApisPage())
    expect(
      screen.getByRole('link', { name: /entrar/i }),
    ).toHaveAttribute('href', '/signin')
  })

  it('chama o BFF com allowUnauthenticated para não estourar 401', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await ApisPage())
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/catalog',
      expect.objectContaining({ allowUnauthenticated: true }),
    )
  })

  it('quando o BFF falha mostra estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('boom'))
    render(await ApisPage())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('quando não há itens mostra estado vazio', async () => {
    mockBffJson.mockResolvedValue(makeResponse([]))
    render(await ApisPage())
    expect(screen.getByText(/nenhuma api/i)).toBeInTheDocument()
  })

  it('renderiza os itens do catálogo com CTA de detalhe navegável (batch 3)', async () => {
    mockBffJson.mockResolvedValue(
      makeResponse([
        makeItem(),
        makeItem({ id: '48', slug: 'agendamento', title: 'Agendamento' }),
      ]),
    )
    render(await ApisPage())
    expect(
      screen.getByRole('heading', { level: 2, name: /VINC FHIR Delivery/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: /^Agendamento$/i }),
    ).toBeInTheDocument()
    // Batch 3: `/[slug]` existe → CTA "Ver detalhes" agora é um link real para
    // `/<slug>`. Não há mais botão desabilitado.
    const detailCtas = screen.getAllByRole('link', { name: /ver detalhes/i })
    expect(detailCtas).toHaveLength(2)
    expect(detailCtas[0]).toHaveAttribute('href', '/vinc-fhir-delivery')
    expect(detailCtas[1]).toHaveAttribute('href', '/agendamento')
    expect(
      screen.queryByRole('button', { name: /ver detalhes/i }),
    ).toBeNull()
  })

  it('exibe os products do item (no card e como filtro)', async () => {
    mockBffJson.mockResolvedValue(makeResponse([makeItem()]))
    render(await ApisPage())
    // F2.3: o product aparece no card (dd) e também como chip de filtro.
    expect(screen.getAllByText('resultados-product').length).toBeGreaterThanOrEqual(1)
    expect(
      screen.getByRole('button', { name: 'resultados-product' }),
    ).toBeInTheDocument()
  })

  it('exporta metadata própria do catálogo (não herda o título genérico)', () => {
    expect(metadata.title).toBe('Catálogo de APIs')
    expect(metadata.description).toBeTruthy()
  })
})
