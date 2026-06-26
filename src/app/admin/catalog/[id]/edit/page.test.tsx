import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminCatalogItem } from '@/lib/adminService'

vi.mock('@/lib/bffClient', () => {
  class BffApiError extends Error {
    constructor(
      message: string,
      public readonly status: number,
      public readonly requestId: string | null = null,
    ) {
      super(message)
    }
  }
  return { bffJson: vi.fn(), BffApiError }
})
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

import { EditCatalogContent } from './page'
import { bffJson, BffApiError } from '@/lib/bffClient'

const mockBffJson = vi.mocked(bffJson)

function item(o: Partial<AdminCatalogItem> = {}): AdminCatalogItem {
  return {
    id: '47',
    slug: 'existente',
    title: 'API Existente',
    summary: 'resumo',
    apiProducts: ['p1'],
    isPublished: true,
    ...o,
  } as unknown as AdminCatalogItem
}

beforeEach(() => mockBffJson.mockReset())

describe('Edit catalog page (/admin/catalog/[id]/edit)', () => {
  it('busca o item pelo endpoint individual (não a lista inteira)', async () => {
    mockBffJson.mockResolvedValueOnce(item())
    render(await EditCatalogContent({ id: '47' }))
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/catalog/47')
  })

  it('pré-preenche o editor com o item encontrado', async () => {
    mockBffJson.mockResolvedValueOnce(item())
    render(await EditCatalogContent({ id: '47' }))
    expect(screen.getByText(/Editar: API Existente/)).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveValue('API Existente')
    expect(screen.getByLabelText('Slug')).toHaveValue('existente')
    expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeInTheDocument()
  })

  it('id malformado → notFound antes de chamar o BFF', async () => {
    await expect(EditCatalogContent({ id: 'abc' })).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockBffJson).not.toHaveBeenCalled()
  })

  it('item inexistente (404 do BFF) → notFound', async () => {
    mockBffJson.mockRejectedValueOnce(new BffApiError('nao encontrado', 404, null))
    await expect(EditCatalogContent({ id: '99' })).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('BFF falha (erro não-404) → painel de erro', async () => {
    mockBffJson.mockRejectedValueOnce(new BffApiError('boom', 500, null))
    render(await EditCatalogContent({ id: '47' }))
    expect(screen.getByText('Catálogo indisponível')).toBeInTheDocument()
  })
})
