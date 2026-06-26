import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getTaxonomyTermBySlugMock, listTaxonomyTermsMock, bffJsonMock, notFoundMock } = vi.hoisted(() => ({
  getTaxonomyTermBySlugMock: vi.fn(),
  listTaxonomyTermsMock: vi.fn(),
  bffJsonMock: vi.fn(),
  notFoundMock: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))
vi.mock('@/lib/taxonomy/store', () => ({
  getTaxonomyTermBySlug: getTaxonomyTermBySlugMock,
  listTaxonomyTerms: listTaxonomyTermsMock,
}))
vi.mock('@/lib/bffClient', () => ({ bffJson: bffJsonMock }))
vi.mock('next/navigation', () => ({ notFound: notFoundMock }))

import CategoryPage, { generateMetadata } from './page'

const term = {
  id: 't1', vocabularyId: 'v1', parentId: null, name: 'Saúde', slug: 'saude',
  description: 'Área de saúde', weight: 0, createdAt: '', updatedAt: '',
}
function params(slug: string) {
  return { params: Promise.resolve({ slug }) }
}

describe('CategoryPage (/categories/[slug])', () => {
  beforeEach(() => {
    getTaxonomyTermBySlugMock.mockReset()
    listTaxonomyTermsMock.mockReset().mockResolvedValue([])
    bffJsonMock.mockReset()
    notFoundMock.mockClear()
  })

  it('slug inválido → notFound', async () => {
    await expect(CategoryPage(params('Bad Slug!'))).rejects.toThrow('NEXT_NOT_FOUND')
    expect(getTaxonomyTermBySlugMock).not.toHaveBeenCalled()
  })

  it('termo inexistente → notFound', async () => {
    getTaxonomyTermBySlugMock.mockResolvedValue(null)
    await expect(CategoryPage(params('fantasma'))).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('renderiza o termo e as APIs do catálogo na categoria (match por nome)', async () => {
    getTaxonomyTermBySlugMock.mockResolvedValue(term)
    listTaxonomyTermsMock.mockResolvedValue([term])
    bffJsonMock.mockResolvedValue({
      items: [
        { id: 'a1', slug: 'exames', title: 'API Exames', summary: 's', apiProducts: [], categories: ['Saúde'], updatedAt: '', alias: '/exames', specUrl: null, imageUrl: null },
        { id: 'a2', slug: 'outra', title: 'API Outra', summary: '', apiProducts: [], categories: ['Financeiro'], updatedAt: '', alias: '/outra', specUrl: null, imageUrl: null },
      ],
      accessPolicy: { enabled: false },
    })
    render(await CategoryPage(params('saude')))
    expect(screen.getByRole('heading', { name: 'Saúde', level: 1 })).toBeInTheDocument()
    // Só a API com categoria "Saúde" aparece.
    expect(screen.getByText('API Exames')).toBeInTheDocument()
    expect(screen.queryByText('API Outra')).not.toBeInTheDocument()
  })

  it('catálogo gated (null) → mensagem de login', async () => {
    getTaxonomyTermBySlugMock.mockResolvedValue(term)
    bffJsonMock.mockResolvedValue(null)
    render(await CategoryPage(params('saude')))
    expect(screen.getByText(/faça login/i)).toBeInTheDocument()
  })

  it('generateMetadata usa o nome do termo', async () => {
    getTaxonomyTermBySlugMock.mockResolvedValue(term)
    expect(await generateMetadata(params('saude'))).toMatchObject({ title: 'Categoria: Saúde' })
  })
})
