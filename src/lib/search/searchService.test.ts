import { beforeEach, describe, expect, it, vi } from 'vitest'
import { searchPortal } from './searchService'
import { listPublishedContent, type ContentItem, type ContentType } from '@/lib/content/store'
import { listCatalog } from '@/lib/catalogService'
import type { CurrentUser } from '@/lib/auth'
import type { CatalogItem } from '@/lib/catalogService'

vi.mock('@/lib/content/store', () => ({ listPublishedContent: vi.fn() }))
vi.mock('@/lib/catalogService', () => ({ listCatalog: vi.fn() }))

const mockListContent = vi.mocked(listPublishedContent)
const mockListCatalog = vi.mocked(listCatalog)

const user: CurrentUser = { id: 'u1', email: 'a@b.com', roles: ['authenticated'] } as CurrentUser

function content(o: Partial<ContentItem> & { type: ContentType }): ContentItem {
  return {
    id: 'c1',
    slug: 'slug',
    title: 'Título',
    summary: 'Resumo',
    bodyMarkdown: '',
    status: 'published',
    authorId: 'a',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    publishedAt: '2026-01-01T00:00:00.000Z',
    scheduledFor: null,
    ...o,
  }
}

function api(o: Partial<CatalogItem>): CatalogItem {
  return {
    id: 'a1',
    slug: 'pagamentos',
    title: 'API de Pagamentos',
    summary: 'Cobranças e pagamentos',
    apiProducts: [],
    categories: ['Financeiro'],
    updatedAt: '2026-02-01T00:00:00.000Z',
    alias: '/pagamentos',
    specUrl: null,
    imageUrl: null,
    ...o,
  }
}

function contentByType(map: Partial<Record<ContentType, ContentItem[]>>) {
  mockListContent.mockImplementation((type: ContentType) => Promise.resolve(map[type] ?? []))
}

beforeEach(() => {
  mockListContent.mockReset().mockResolvedValue([])
  mockListCatalog.mockReset().mockResolvedValue({ items: [], accessPolicy: {} as never })
})

describe('searchPortal', () => {
  it('query vazia → total 0 e não consulta o catálogo', async () => {
    const res = await searchPortal({ q: '   ', user })
    expect(res.total).toBe(0)
    expect(res.results).toEqual([])
    expect(mockListCatalog).not.toHaveBeenCalled()
  })

  it('casa conteúdo por título e monta a URL por tipo', async () => {
    contentByType({
      doc: [content({ id: 'd1', type: 'doc', slug: 'oauth', title: 'Guia de OAuth' })],
    })
    const res = await searchPortal({ q: 'oauth', user: null })
    expect(res.total).toBe(1)
    expect(res.results[0]).toMatchObject({ kind: 'doc', url: '/docs/oauth', id: 'd1' })
  })

  it('inclui API só com usuário autenticado', async () => {
    mockListCatalog.mockResolvedValue({
      items: [api({ title: 'API de Pagamentos' })],
      accessPolicy: {} as never,
    })

    const semUser = await searchPortal({ q: 'pagamentos', user: null })
    expect(semUser.results.some((r) => r.kind === 'api')).toBe(false)
    expect(mockListCatalog).not.toHaveBeenCalled()

    const comUser = await searchPortal({ q: 'pagamentos', user })
    expect(comUser.results.some((r) => r.kind === 'api')).toBe(true)
    expect(comUser.results[0]).toMatchObject({ kind: 'api', url: '/pagamentos' })
  })

  it('computa facetas por tipo e por categoria', async () => {
    contentByType({
      doc: [content({ id: 'd1', type: 'doc', slug: 'a', title: 'pagamento doc' })],
      faq: [content({ id: 'f1', type: 'faq', slug: 'b', title: 'pagamento faq' })],
    })
    mockListCatalog.mockResolvedValue({
      items: [api({ title: 'pagamento api', categories: ['Financeiro'] })],
      accessPolicy: {} as never,
    })
    const res = await searchPortal({ q: 'pagamento', user })
    expect(res.facets.kinds).toEqual(
      expect.arrayContaining([
        { value: 'doc', count: 1 },
        { value: 'faq', count: 1 },
        { value: 'api', count: 1 },
      ]),
    )
    expect(res.facets.categories).toEqual([{ value: 'Financeiro', count: 1 }])
  })

  it('filtra por kind sem alterar as facetas (contagens completas)', async () => {
    contentByType({
      doc: [content({ id: 'd1', type: 'doc', slug: 'a', title: 'pagamento doc' })],
      faq: [content({ id: 'f1', type: 'faq', slug: 'b', title: 'pagamento faq' })],
    })
    const res = await searchPortal({ q: 'pagamento', user: null, kind: 'doc' })
    expect(res.results).toHaveLength(1)
    expect(res.results[0]!.kind).toBe('doc')
    // a faceta ainda mostra os dois tipos disponíveis
    expect(res.facets.kinds).toHaveLength(2)
  })

  it('filtra por categoria (só APIs daquela categoria)', async () => {
    mockListCatalog.mockResolvedValue({
      items: [
        api({ id: 'a1', title: 'pagamento financeiro', categories: ['Financeiro'] }),
        api({ id: 'a2', title: 'pagamento saude', categories: ['Saúde'] }),
      ],
      accessPolicy: {} as never,
    })
    const res = await searchPortal({ q: 'pagamento', user, category: 'Financeiro' })
    expect(res.results).toHaveLength(1)
    expect(res.results[0]!.id).toBe('a1')
  })

  it('ordena por score (título acima de corpo)', async () => {
    contentByType({
      doc: [
        content({ id: 'corpo', type: 'doc', slug: 'corpo', title: 'Outro', bodyMarkdown: 'fhir aqui' }),
        content({ id: 'titulo', type: 'doc', slug: 'titulo', title: 'fhir guia' }),
      ],
    })
    const res = await searchPortal({ q: 'fhir', user: null })
    expect(res.results.map((r) => r.id)).toEqual(['titulo', 'corpo'])
  })

  it('page só entra se tiver destino conhecido (contact)', async () => {
    contentByType({
      page: [
        content({ id: 'p1', type: 'page', slug: 'contact', title: 'pagamento contato' }),
        content({ id: 'p2', type: 'page', slug: 'aleatoria', title: 'pagamento aleatoria' }),
      ],
    })
    const res = await searchPortal({ q: 'pagamento', user: null })
    expect(res.results).toHaveLength(1)
    expect(res.results[0]).toMatchObject({ id: 'p1', url: '/contact' })
  })

  it('descarta API com alias não-interno (defesa contra href hostil)', async () => {
    mockListCatalog.mockResolvedValue({
      items: [
        api({ id: 'ok', title: 'pagamento ok', alias: '/pagamentos' }),
        api({ id: 'mau', title: 'pagamento mau', alias: 'javascript:alert(1)' }),
        api({ id: 'rel', title: 'pagamento rel', alias: '//evil.test/x' }),
      ],
      accessPolicy: {} as never,
    })
    const res = await searchPortal({ q: 'pagamento', user })
    expect(res.results.map((r) => r.id)).toEqual(['ok'])
  })

  it('fail-soft: catálogo lança → ainda retorna conteúdo', async () => {
    contentByType({ doc: [content({ id: 'd1', type: 'doc', slug: 'a', title: 'pagamento doc' })] })
    mockListCatalog.mockRejectedValue(new Error('apigee down'))
    const res = await searchPortal({ q: 'pagamento', user })
    expect(res.results.map((r) => r.kind)).toEqual(['doc'])
  })
})
