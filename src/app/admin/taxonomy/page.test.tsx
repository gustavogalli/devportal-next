import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminTaxonomyContent } from './page'
import { bffJson } from '@/lib/bffClient'

vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const mockBffJson = vi.mocked(bffJson)

describe('Admin Taxonomia (/admin/taxonomy)', () => {
  beforeEach(() => mockBffJson.mockReset())

  it('carrega vocabulários + termos e renderiza o gerenciador', async () => {
    mockBffJson
      .mockResolvedValueOnce({
        vocabularies: [{ id: 'v1', machineName: 'areas', label: 'Áreas', description: '', createdAt: '', updatedAt: '' }],
      })
      .mockResolvedValueOnce({
        terms: [{ id: 't1', vocabularyId: 'v1', parentId: null, name: 'Saúde', slug: 'saude', description: '', weight: 0, createdAt: '', updatedAt: '' }],
      })
    render(await AdminTaxonomyContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/taxonomy/vocabularies')
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/taxonomy/terms')
    // Vocabulário "Áreas" é um botão de seleção; o termo aparece pelo slug na árvore.
    expect(screen.getByRole('button', { name: 'Áreas' })).toBeInTheDocument()
    expect(screen.getByText('/saude')).toBeInTheDocument()
  })

  it('erro → painel indisponível', async () => {
    // Primeira chamada rejeita (catch); segunda resolve (evita unhandled rejection no Promise.all).
    mockBffJson.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ terms: [] })
    render(await AdminTaxonomyContent())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })
})
