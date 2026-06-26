import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ContactPage from './page'
import { getPublishedContent } from '@/lib/content/store'
import type { ContentItem } from '@/lib/content/store'

// Contato (/contact) — Server Component. Renderiza a página gerenciável
// (type 'page', slug 'contact') quando publicada; senão, o placeholder estático
// honesto (envio real depende do SMTP oficial). Mocka o store.
vi.mock('@/lib/content/store', () => ({ getPublishedContent: vi.fn() }))
const mockGet = vi.mocked(getPublishedContent)

function makePage(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'pg1',
    type: 'page',
    slug: 'contact',
    title: 'Fale com o time DASA',
    summary: 'Canais oficiais de atendimento.',
    bodyMarkdown: '## Canais\n\nEscreva para [suporte](mailto:suporte@dasa.com.br).',
    status: 'published',
    authorId: 'system',
    createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z',
    publishedAt: '2026-06-25T00:00:00.000Z',
    scheduledFor: null,
    ...o,
  }
}

describe('Contact page (/contact)', () => {
  beforeEach(() => mockGet.mockReset())

  it('sem página gerenciável → placeholder estático (título + aviso SMTP + link FAQ)', async () => {
    mockGet.mockResolvedValue(null)
    render(await ContactPage())
    expect(mockGet).toHaveBeenCalledWith('page', 'contact')
    expect(screen.getByRole('heading', { level: 1, name: /contato/i })).toBeInTheDocument()
    expect(screen.getByText(/smtp/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /faq|d[úu]vidas|perguntas/i })).toHaveAttribute(
      'href',
      '/faq',
    )
  })

  it('com página gerenciável publicada → renderiza título + Markdown da página', async () => {
    mockGet.mockResolvedValue(makePage())
    render(await ContactPage())
    expect(
      screen.getByRole('heading', { level: 1, name: 'Fale com o time DASA' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Canais' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'suporte' })).toHaveAttribute(
      'href',
      'mailto:suporte@dasa.com.br',
    )
    // não mostra o aviso de placeholder quando a página gerenciável existe
    expect(screen.queryByText(/formulário em configuração/i)).not.toBeInTheDocument()
  })
})
