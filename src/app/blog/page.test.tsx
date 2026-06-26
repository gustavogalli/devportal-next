import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BlogPage from './page'
import { listPublishedContent } from '@/lib/content/store'
import type { ContentItem } from '@/lib/content/store'

// Blog (/blog) — Server Component que lê o store de conteúdo. Mocka o store.
vi.mock('@/lib/content/store', () => ({ listPublishedContent: vi.fn() }))
const mockList = vi.mocked(listPublishedContent)

function makePost(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'p1',
    type: 'post',
    slug: 'bem-vindo',
    title: 'Bem-vindo',
    summary: 'Resumo do post.',
    bodyMarkdown: '# x',
    status: 'published',
    authorId: 'system',
    createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z',
    publishedAt: '2026-06-25T00:00:00.000Z',
    scheduledFor: null,
    ...o,
  }
}

describe('Blog page (/blog)', () => {
  beforeEach(() => mockList.mockReset())

  it('sem posts → estado vazio', async () => {
    mockList.mockResolvedValue([])
    render(await BlogPage())
    expect(screen.getByText(/nenhum post publicado/i)).toBeInTheDocument()
  })

  it('lista posts publicados com link de leitura', async () => {
    mockList.mockResolvedValue([
      makePost(),
      makePost({ id: 'p2', slug: 'novidade', title: 'Novidade' }),
    ])
    render(await BlogPage())
    expect(screen.getByRole('heading', { level: 2, name: 'Bem-vindo' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Novidade' })).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: /ler post/i })
    expect(links[0]).toHaveAttribute('href', '/blog/bem-vindo')
  })
})
