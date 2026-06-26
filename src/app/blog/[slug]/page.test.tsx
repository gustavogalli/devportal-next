import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BlogPostPage, { generateMetadata } from './page'
import { getPublishedContent } from '@/lib/content/store'
import { notFound } from 'next/navigation'
import type { ContentItem } from '@/lib/content/store'

vi.mock('@/lib/content/store', () => ({ getPublishedContent: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))

const mockGet = vi.mocked(getPublishedContent)
const mockNotFound = vi.mocked(notFound)

function makePost(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'p1',
    type: 'post',
    slug: 'bem-vindo',
    title: 'Bem-vindo ao Portal',
    summary: '',
    bodyMarkdown: '## Seção interna\n\nConteúdo **em negrito** aqui.',
    status: 'published',
    authorId: 'system',
    createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z',
    publishedAt: '2026-06-25T00:00:00.000Z',
    scheduledFor: null,
    ...o,
  }
}

const params = (slug: string) => Promise.resolve({ slug })

describe('Blog post page (/blog/[slug])', () => {
  beforeEach(() => {
    mockGet.mockReset()
    mockNotFound.mockClear()
  })

  it('slug inválido → notFound sem consultar o store', async () => {
    await expect(BlogPostPage({ params: params('Inválido!!') })).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('post inexistente → notFound', async () => {
    mockGet.mockResolvedValue(null)
    await expect(BlogPostPage({ params: params('bem-vindo') })).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
  })

  it('post publicado → título + markdown renderizado (negrito) + voltar', async () => {
    mockGet.mockResolvedValue(makePost())
    render(await BlogPostPage({ params: params('bem-vindo') }))
    expect(
      screen.getByRole('heading', { level: 1, name: /Bem-vindo ao Portal/i }),
    ).toBeInTheDocument()
    // markdown renderizado: heading interno + negrito
    expect(screen.getByRole('heading', { level: 2, name: 'Seção interna' })).toBeInTheDocument()
    expect(screen.getByText('em negrito').tagName.toLowerCase()).toBe('strong')
    expect(screen.getByRole('link', { name: /voltar ao blog/i })).toHaveAttribute('href', '/blog')
  })

  it('generateMetadata usa o título do post; inválido/ausente → não encontrado', async () => {
    mockGet.mockResolvedValue(makePost())
    expect((await generateMetadata({ params: params('bem-vindo') })).title).toMatch(/Bem-vindo/)
    expect((await generateMetadata({ params: params('BAD!!') })).title).toMatch(/não encontrado/i)
  })
})
