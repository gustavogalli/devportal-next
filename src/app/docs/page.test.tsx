import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DocsPage, { metadata } from './page'
import { listPublishedContent } from '@/lib/content/store'
import type { ContentItem } from '@/lib/content/store'

// Documentação (/docs) — Server Component que combina o onboarding estático com
// os documentos PUBLICADOS do store de conteúdo. Mocka o store.
vi.mock('@/lib/content/store', () => ({ listPublishedContent: vi.fn() }))
const mockList = vi.mocked(listPublishedContent)

function makeDoc(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'd1',
    type: 'doc',
    slug: 'guia-de-inicio',
    title: 'Guia de início',
    summary: 'Como autenticar e fazer a primeira chamada.',
    bodyMarkdown: '# Início',
    status: 'published',
    authorId: 'system',
    createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z',
    publishedAt: '2026-06-25T00:00:00.000Z',
    scheduledFor: null,
    ...o,
  }
}

describe('DocsPage (/docs)', () => {
  beforeEach(() => mockList.mockReset())

  it('mantém o onboarding estático (passos + atalho ao catálogo) mesmo sem docs', async () => {
    mockList.mockResolvedValue([])
    render(await DocsPage())
    expect(
      screen.getByRole('heading', { name: 'Portal do Desenvolvedor DASA' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Como começar')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /catálogo de APIs/ })).toBeInTheDocument()
    // sem docs publicados → consulta o store por type 'doc'
    expect(mockList).toHaveBeenCalledWith('doc')
  })

  it('lista os documentos publicados com link para o detalhe', async () => {
    mockList.mockResolvedValue([
      makeDoc(),
      makeDoc({ id: 'd2', slug: 'webhooks', title: 'Webhooks' }),
    ])
    render(await DocsPage())
    expect(screen.getByRole('heading', { level: 3, name: 'Guia de início' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Webhooks' })).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: /abrir documento/i })
    expect(links[0]).toHaveAttribute('href', '/docs/guia-de-inicio')
    expect(links[1]).toHaveAttribute('href', '/docs/webhooks')
  })

  it('metadata.title é curto (sem duplicar o sufixo da marca via template)', () => {
    expect(metadata.title).toBe('Documentação')
  })
})
