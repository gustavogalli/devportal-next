import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CatalogDetailPage, { generateMetadata } from './page'
import { bffJson, BffApiError } from '@/lib/bffClient'
import { notFound } from 'next/navigation'
import type { CatalogItem } from '@/lib/catalogService'

// Phase 3 Wave 12 batch 3 — Catalog detail (/[slug]). Mantém BffApiError real
// (instanceof no handler de 404) e mocka só bffJson.
vi.mock('@/lib/bffClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/bffClient')>()
  return { ...actual, bffJson: vi.fn() }
})
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))

const mockBffJson = vi.mocked(bffJson)
const mockNotFound = vi.mocked(notFound)

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: '47',
    slug: 'vinc-fhir-delivery',
    title: 'VINC FHIR Delivery',
    summary: 'Entrega de resultados FHIR.',
    apiProducts: ['resultados-product'],
    categories: ['Resultados'],
    updatedAt: '2026-06-16T00:00:00Z',
    alias: '/vinc-fhir-delivery',
    specUrl: null,
    imageUrl: null,
    ...overrides,
  }
}
const params = (slug: string) => Promise.resolve({ slug })

describe('Catalog detail page (/[slug])', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
    mockNotFound.mockClear()
  })

  it('slug inválido → notFound (SLUG-XSS-DEFENSE) sem chamar o BFF', async () => {
    await expect(
      CatalogDetailPage({ params: params('UPPER CASE!!') }),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
    expect(mockBffJson).not.toHaveBeenCalled()
  })

  it('não autenticado (BFF retorna null) → CTA de login', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await CatalogDetailPage({ params: params('vinc-fhir-delivery') }))
    expect(screen.getByRole('link', { name: /entrar/i })).toHaveAttribute(
      'href',
      '/signin',
    )
  })

  it('BFF 404 → notFound', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('nope', 404, null))
    await expect(
      CatalogDetailPage({ params: params('inexistente') }),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
  })

  it('BFF 502 → estado de erro (NÃO notFound)', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('boom', 502, null))
    render(await CatalogDetailPage({ params: params('vinc-fhir-delivery') }))
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
    expect(mockNotFound).not.toHaveBeenCalled()
  })

  it('item OK → título, products, categoria, voltar ao catálogo, sandbox ativo', async () => {
    mockBffJson.mockResolvedValue(makeItem())
    render(await CatalogDetailPage({ params: params('vinc-fhir-delivery') }))
    expect(
      screen.getByRole('heading', { level: 1, name: /VINC FHIR Delivery/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('resultados-product')).toBeInTheDocument()
    expect(screen.getByText('Resultados')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /voltar ao cat/i }),
    ).toHaveAttribute('href', '/apis')
    // Sandbox/try-it agora é interativo: o botão "Abrir sandbox" está habilitado.
    expect(screen.getByRole('button', { name: /abrir sandbox/i })).toBeEnabled()
  })

  it('renderiza a Descrição (bodyHtml) com formatação sanitizada', async () => {
    mockBffJson.mockResolvedValue({
      ...makeItem(),
      bodyHtml: '<p>Texto <strong>rico</strong> da API.</p>',
    })
    render(await CatalogDetailPage({ params: params('vinc-fhir-delivery') }))
    expect(
      screen.getByRole('heading', { level: 2, name: /Descrição/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('rico')).toBeInTheDocument()
  })

  it('remove conteúdo perigoso do bodyHtml antes de renderizar (XSS armazenado)', async () => {
    mockBffJson.mockResolvedValue({
      ...makeItem(),
      bodyHtml: '<p>ok</p><script>window.__xss=1</script><img src=x onerror="alert(1)">',
    })
    const { container } = render(
      await CatalogDetailPage({ params: params('vinc-fhir-delivery') }),
    )
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(container.innerHTML).not.toContain('onerror')
    expect(screen.getByText('ok')).toBeInTheDocument()
  })

  it('exibe versão e formato OpenAPI quando presentes', async () => {
    mockBffJson.mockResolvedValue({ ...makeItem(), version: '2.1.0', openapi: '3.0.3' })
    render(await CatalogDetailPage({ params: params('vinc-fhir-delivery') }))
    expect(screen.getByText('Versão')).toBeInTheDocument()
    expect(screen.getByText('2.1.0')).toBeInTheDocument()
    expect(screen.getByText('OpenAPI 3.0.3')).toBeInTheDocument()
  })

  it('omite versão/formato quando ausentes (sem regressão)', async () => {
    mockBffJson.mockResolvedValue(makeItem())
    render(await CatalogDetailPage({ params: params('vinc-fhir-delivery') }))
    expect(screen.queryByText('Versão')).toBeNull()
    expect(screen.queryByText('Formato')).toBeNull()
  })

  it('sem bodyHtml → não renderiza a seção Descrição', async () => {
    mockBffJson.mockResolvedValue(makeItem())
    render(await CatalogDetailPage({ params: params('vinc-fhir-delivery') }))
    expect(
      screen.queryByRole('heading', { level: 2, name: /Descrição/i }),
    ).toBeNull()
  })

  it('chama o BFF com o slug encodado + allowUnauthenticated', async () => {
    mockBffJson.mockResolvedValue(makeItem())
    await CatalogDetailPage({ params: params('vinc-fhir-delivery') })
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/catalog/slug/vinc-fhir-delivery',
      expect.objectContaining({ allowUnauthenticated: true }),
    )
  })

  it('generateMetadata deriva título do slug e protege slug inválido', async () => {
    const ok = await generateMetadata({ params: params('vinc-fhir-delivery') })
    expect(ok.title).toMatch(/Vinc Fhir Delivery/)
    const bad = await generateMetadata({ params: params('BAD !!') })
    expect(bad.title).toMatch(/não encontrada/i)
  })
})
