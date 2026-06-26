import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EditContentContent } from './page'
import { bffJson } from '@/lib/bffClient'
import type { ContentItem } from '@/lib/content/store'

// bffClient mockado expondo um BffApiError stub (a página detecta 404 → notFound).
vi.mock('@/lib/bffClient', () => {
  class BffApiError extends Error {
    constructor(
      message: string,
      public readonly status: number,
      public readonly requestId: string | null = null,
      public readonly details: unknown = null,
    ) {
      super(message)
    }
  }
  return { bffJson: vi.fn(), BffApiError }
})
const { notFoundMock } = vi.hoisted(() => ({
  notFoundMock: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))
vi.mock('next/navigation', () => ({
  notFound: notFoundMock,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

const mockBffJson = vi.mocked(bffJson)

import { BffApiError } from '@/lib/bffClient'

function item(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'c-1',
    type: 'doc',
    slug: 'guia',
    title: 'Guia inicial',
    summary: 'resumo',
    bodyMarkdown: '# Guia',
    status: 'published',
    authorId: 'admin',
    createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z',
    publishedAt: '2026-06-25T00:00:00.000Z',
    scheduledFor: null,
    ...o,
  }
}

describe('Admin editar conteúdo (/admin/content/[id]/edit)', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
    notFoundMock.mockClear()
  })

  it('carrega o item e prefilla o editor', async () => {
    mockBffJson.mockResolvedValue(item())
    render(await EditContentContent({ id: 'c-1' }))
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/content/c-1')
    expect(screen.getByDisplayValue('Guia inicial')).toBeInTheDocument()
    // update não mostra o seletor de tipo.
    expect(screen.queryByLabelText(/tipo/i)).not.toBeInTheDocument()
  })

  it('carrega e exibe o histórico de revisões', async () => {
    mockBffJson
      .mockResolvedValueOnce(item())
      .mockResolvedValueOnce({
        revisions: [
          {
            id: 'rev-2', contentId: 'c-1', revision: 2, title: 'Guia inicial', summary: '',
            slug: 'guia', status: 'published', scheduledFor: null, editorId: 'admin',
            note: 'Atualização', createdAt: '2026-06-25T01:00:00.000Z',
          },
          {
            id: 'rev-1', contentId: 'c-1', revision: 1, title: 'Guia v1', summary: '',
            slug: 'guia', status: 'draft', scheduledFor: null, editorId: 'admin',
            note: 'Criação', createdAt: '2026-06-25T00:00:00.000Z',
          },
        ],
      })
    render(await EditContentContent({ id: 'c-1' }))
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/content/c-1/revisions')
    expect(screen.getByText(/histórico de revisões/i)).toBeInTheDocument()
    expect(screen.getByText('Criação')).toBeInTheDocument()
    // A revisão mais nova (#2) é "atual"; a #1 oferece "Reverter".
    expect(screen.getByRole('button', { name: /reverter/i })).toBeInTheDocument()
  })

  it('404 → notFound', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('não encontrado', 404, null))
    await expect(EditContentContent({ id: 'c-9' })).rejects.toThrow('NEXT_NOT_FOUND')
    expect(notFoundMock).toHaveBeenCalled()
  })

  it('erro genérico → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('boom', 500, null))
    render(await EditContentContent({ id: 'c-1' }))
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })
})
