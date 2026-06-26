import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SearchContent } from './page'
import { bffJson } from '@/lib/bffClient'
import type { SearchResponse } from '@/lib/search/ranking'

vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))

const mockBffJson = vi.mocked(bffJson)

const withResults: SearchResponse = {
  query: 'pagamento',
  total: 2,
  results: [
    {
      kind: 'api',
      id: 'a1',
      title: 'API de Pagamentos',
      summary: 'Cobranças',
      url: '/pagamentos',
      categories: ['Financeiro'],
      score: 16,
      updatedAt: '2026-02-01T00:00:00.000Z',
    },
    {
      kind: 'doc',
      id: 'd1',
      title: 'Guia de Pagamento',
      summary: '',
      url: '/docs/guia',
      categories: [],
      score: 8,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  facets: {
    kinds: [
      { value: 'api', count: 1 },
      { value: 'doc', count: 1 },
    ],
    categories: [{ value: 'Financeiro', count: 1 }],
  },
}

beforeEach(() => mockBffJson.mockReset())

describe('Busca (/search)', () => {
  it('sem query: mostra dica e NÃO chama o BFF', async () => {
    render(await SearchContent({ q: '', kind: null, category: null }))
    expect(screen.getByText(/digite um termo/i)).toBeInTheDocument()
    expect(mockBffJson).not.toHaveBeenCalled()
  })

  it('com query: renderiza resultados, facetas e contagem', async () => {
    mockBffJson.mockResolvedValue(withResults)
    render(await SearchContent({ q: 'pagamento', kind: null, category: null }))
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/search?q=pagamento',
      { allowUnauthenticated: true },
    )
    expect(screen.getByText('API de Pagamentos')).toBeInTheDocument()
    expect(screen.getByText('Guia de Pagamento')).toBeInTheDocument()
    expect(screen.getByText('2 resultados')).toBeInTheDocument()
    // facetas (tipo + categoria) com contagem
    expect(screen.getByRole('link', { name: /API \(1\)/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Financeiro \(1\)/ })).toBeInTheDocument()
  })

  it('propaga filtros de kind/category ao BFF', async () => {
    mockBffJson.mockResolvedValue({ ...withResults, results: [], total: 0 })
    render(await SearchContent({ q: 'pagamento', kind: 'doc', category: 'Financeiro' }))
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/search?q=pagamento&kind=doc&category=Financeiro',
      { allowUnauthenticated: true },
    )
  })

  it('zero resultados: mostra mensagem vazia', async () => {
    mockBffJson.mockResolvedValue({
      query: 'xyz',
      total: 0,
      results: [],
      facets: { kinds: [], categories: [] },
    })
    render(await SearchContent({ q: 'xyz', kind: null, category: null }))
    expect(screen.getByText(/nenhum resultado/i)).toBeInTheDocument()
  })

  it('erro do BFF: painel indisponível', async () => {
    mockBffJson.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(withResults)
    render(await SearchContent({ q: 'pagamento', kind: null, category: null }))
    expect(screen.getByText(/indispon[íi]ve/i)).toBeInTheDocument()
  })
})
