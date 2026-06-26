import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DocPage, { generateMetadata } from './page'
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

function makeDoc(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'd1',
    type: 'doc',
    slug: 'guia-de-inicio',
    title: 'Guia de início',
    summary: '',
    bodyMarkdown: '## Autenticação\n\nUse a credencial **consumer key** aqui.',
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

describe('Doc page (/docs/[slug])', () => {
  beforeEach(() => {
    mockGet.mockReset()
    mockNotFound.mockClear()
  })

  it('slug inválido → notFound sem consultar o store', async () => {
    await expect(DocPage({ params: params('Inválido!!') })).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('documento inexistente → notFound', async () => {
    mockGet.mockResolvedValue(null)
    await expect(DocPage({ params: params('guia-de-inicio') })).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
  })

  it('consulta o store pelo type "doc"', async () => {
    mockGet.mockResolvedValue(makeDoc())
    render(await DocPage({ params: params('guia-de-inicio') }))
    expect(mockGet).toHaveBeenCalledWith('doc', 'guia-de-inicio')
  })

  it('documento publicado → título + markdown renderizado + voltar para /docs', async () => {
    mockGet.mockResolvedValue(makeDoc())
    render(await DocPage({ params: params('guia-de-inicio') }))
    expect(
      screen.getByRole('heading', { level: 1, name: /Guia de início/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Autenticação' })).toBeInTheDocument()
    expect(screen.getByText('consumer key').tagName.toLowerCase()).toBe('strong')
    expect(screen.getByRole('link', { name: /voltar.*documenta/i })).toHaveAttribute('href', '/docs')
  })

  it('generateMetadata usa o título do documento; inválido/ausente → não encontrado', async () => {
    mockGet.mockResolvedValue(makeDoc())
    expect((await generateMetadata({ params: params('guia-de-inicio') })).title).toMatch(/Guia/)
    expect((await generateMetadata({ params: params('BAD!!') })).title).toMatch(/não encontrado/i)
  })
})
