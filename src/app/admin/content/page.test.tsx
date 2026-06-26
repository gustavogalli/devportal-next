import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminContentContent } from './page'
import { bffJson } from '@/lib/bffClient'
import type { ContentItem } from '@/lib/content/store'

// Admin — Conteúdo (/admin/content). Lista todos os itens (rascunhos + publicados)
// com ações por linha. ContentActions é client (useRouter) → mock de next/navigation.
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
const mockBffJson = vi.mocked(bffJson)

function item(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'c-1',
    type: 'post',
    slug: 'ola',
    title: 'Olá mundo',
    summary: '',
    bodyMarkdown: '# Olá',
    status: 'draft',
    authorId: 'admin',
    createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z',
    publishedAt: null,
    scheduledFor: null,
    ...o,
  }
}

describe('Admin content (/admin/content) content', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('chama o BFF de conteúdo', async () => {
    mockBffJson.mockResolvedValue({ items: [item()] })
    render(await AdminContentContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/content')
  })

  it('BFF falha → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('boom'))
    render(await AdminContentContent())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('vazio → empty-state', async () => {
    mockBffJson.mockResolvedValue({ items: [] })
    render(await AdminContentContent())
    expect(screen.getByText(/nenhum conteúdo/i)).toBeInTheDocument()
  })

  it('lista com título, tipo, status e ações por linha', async () => {
    mockBffJson.mockResolvedValue({
      items: [
        item({ id: 'c-1', title: 'Rascunho X', status: 'draft', type: 'post' }),
        item({ id: 'c-2', title: 'Pub Y', status: 'published', type: 'faq' }),
      ],
    })
    render(await AdminContentContent())
    expect(screen.getByText('Rascunho X')).toBeInTheDocument()
    expect(screen.getByText('Pub Y')).toBeInTheDocument()
    expect(screen.getByText('FAQ')).toBeInTheDocument()
    // rascunho → botão Publicar; publicado → Despublicar.
    expect(screen.getByRole('button', { name: 'Publicar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Despublicar' })).toBeInTheDocument()
    // link de editar para cada item.
    expect(screen.getAllByRole('link', { name: /editar/i })).toHaveLength(2)
  })
})
