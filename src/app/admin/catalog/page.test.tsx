import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminCatalogContent } from './page'
import { bffJson } from '@/lib/bffClient'
import type { AdminCatalogItem } from '@/lib/adminService'
import { buildQualityGate } from '@/lib/spec/quality'

// Phase 3 Wave 12 batch 4 — Admin catalog (/admin/catalog). Lista TODOS os
// API Docs (publicados + rascunhos). isPublished é tri-state (boolean | null).
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
const mockBffJson = vi.mocked(bffJson)

function makeItem(o: Partial<AdminCatalogItem> = {}): AdminCatalogItem {
  return {
    id: 'n1',
    slug: 'vinc-fhir-delivery',
    title: 'VINC FHIR Delivery',
    summary: 'Entrega FHIR',
    apiProducts: ['resultados-product'],
    categories: [],
    updatedAt: '2026-06-10T00:00:00Z',
    alias: '/vinc-fhir-delivery',
    specUrl: null,
    imageUrl: null,
    isPublished: true,
    hasSpec: true,
    createdAt: '2026-06-01T00:00:00Z',
    changedAt: '2026-06-10T00:00:00Z',
    bodyText: 'Entrega FHIR',
    operationsCount: 0,
    specWarnings: [],
    qualityGate: buildQualityGate(null),
    ...o,
  }
}

describe('Admin catalog (/admin/catalog) content', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('chama o BFF do catálogo admin', async () => {
    mockBffJson.mockResolvedValue({ items: [] })
    render(await AdminCatalogContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/catalog')
  })

  it('BFF falha → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('boom'))
    render(await AdminCatalogContent())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('lista vazia → empty-state', async () => {
    mockBffJson.mockResolvedValue({ items: [] })
    render(await AdminCatalogContent())
    expect(screen.getByText(/nenhuma api|nenhum item|vazio/i)).toBeInTheDocument()
  })

  it('renderiza o título dos itens', async () => {
    mockBffJson.mockResolvedValue({ items: [makeItem({ title: 'Token Service' })] })
    render(await AdminCatalogContent())
    expect(
      screen.getByRole('heading', { level: 2, name: /token service/i }),
    ).toBeInTheDocument()
  })

  it('tri-state isPublished=true → Publicado', async () => {
    mockBffJson.mockResolvedValue({ items: [makeItem({ isPublished: true })] })
    render(await AdminCatalogContent())
    expect(screen.getByText(/^publicado$/i)).toBeInTheDocument()
  })

  it('tri-state isPublished=false → Rascunho', async () => {
    mockBffJson.mockResolvedValue({ items: [makeItem({ isPublished: false })] })
    render(await AdminCatalogContent())
    expect(screen.getByText(/^rascunho$/i)).toBeInTheDocument()
  })

  it('tri-state isPublished=null → Desconhecido (não confunde com rascunho)', async () => {
    mockBffJson.mockResolvedValue({ items: [makeItem({ isPublished: null })] })
    render(await AdminCatalogContent())
    expect(screen.getByText(/desconhecido/i)).toBeInTheDocument()
    expect(screen.queryByText(/^rascunho$/i)).not.toBeInTheDocument()
  })

  it('hasSpec=false sinaliza ausência de spec', async () => {
    mockBffJson.mockResolvedValue({ items: [makeItem({ hasSpec: false })] })
    render(await AdminCatalogContent())
    expect(screen.getByText(/sem spec/i)).toBeInTheDocument()
  })
})
