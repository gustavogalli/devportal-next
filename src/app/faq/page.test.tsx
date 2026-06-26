import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import FaqPage from './page'
import { listPublishedContent } from '@/lib/content/store'
import type { ContentItem } from '@/lib/content/store'

// FAQ (/faq) — Server Component. Renderiza as perguntas PUBLICADAS do store
// (type 'faq'); sem nenhuma publicada, cai no conjunto curado estático (sem
// regressão). Cada pergunta = h2 (título) + resposta (Markdown renderizado).
vi.mock('@/lib/content/store', () => ({ listPublishedContent: vi.fn() }))
const mockList = vi.mocked(listPublishedContent)

function makeFaq(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'f1',
    type: 'faq',
    slug: 'como-comeco',
    title: 'Como começo a usar as APIs?',
    summary: '',
    bodyMarkdown: 'Crie uma conta e explore o catálogo.',
    status: 'published',
    authorId: 'system',
    createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z',
    publishedAt: '2026-06-25T00:00:00.000Z',
    scheduledFor: null,
    ...o,
  }
}

describe('FAQ page (/faq)', () => {
  beforeEach(() => mockList.mockReset())

  it('renderiza o título da página', async () => {
    mockList.mockResolvedValue([])
    render(await FaqPage())
    expect(
      screen.getByRole('heading', { level: 1, name: /perguntas frequentes/i }),
    ).toBeInTheDocument()
  })

  it('sem FAQs publicadas → mantém o conjunto curado estático (≥5 perguntas)', async () => {
    mockList.mockResolvedValue([])
    render(await FaqPage())
    expect(mockList).toHaveBeenCalledWith('faq')
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(5)
    // cada pergunta tem ao menos um parágrafo de resposta
    screen.getAllByRole('heading', { level: 2 }).forEach((q) => {
      expect(q.closest('article')?.querySelector('p')).toBeTruthy()
    })
    expect(screen.getByRole('link', { name: /cat[áa]logo/i })).toHaveAttribute('href', '/apis')
  })

  it('com FAQs publicadas → usa o store (pergunta + resposta em Markdown)', async () => {
    mockList.mockResolvedValue([
      makeFaq(),
      makeFaq({ id: 'f2', title: 'Posso testar antes?', bodyMarkdown: 'Sim, use o **sandbox**.' }),
    ])
    render(await FaqPage())
    expect(
      screen.getByRole('heading', { level: 2, name: 'Como começo a usar as APIs?' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Posso testar antes?' })).toBeInTheDocument()
    // resposta vinda do Markdown renderizado (negrito)
    expect(screen.getByText('sandbox').tagName.toLowerCase()).toBe('strong')
    // cada pergunta do store tem parágrafo de resposta
    screen.getAllByRole('heading', { level: 2 }).forEach((q) => {
      expect(q.closest('article')?.querySelector('p')).toBeTruthy()
    })
  })
})
