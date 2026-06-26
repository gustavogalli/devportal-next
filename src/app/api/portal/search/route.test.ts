// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'
import { getCurrentUser } from '@/lib/auth'
import { searchPortal } from '@/lib/search/searchService'
import type { SearchResponse } from '@/lib/search/ranking'

vi.mock('@/lib/auth', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/search/searchService', () => ({ searchPortal: vi.fn() }))

const mockUser = vi.mocked(getCurrentUser)
const mockSearch = vi.mocked(searchPortal)

const emptyResponse: SearchResponse = {
  query: '',
  total: 0,
  results: [],
  facets: { kinds: [], categories: [] },
}

function req(url: string): Request {
  return new Request(url, { headers: { 'x-request-id': 'rid-1' } })
}

beforeEach(() => {
  mockUser.mockReset().mockResolvedValue(null)
  mockSearch.mockReset().mockResolvedValue(emptyResponse)
})

describe('GET /api/portal/search', () => {
  it('é pública: anônimo recebe 200 (não 401)', async () => {
    const res = await GET(req('https://x.test/api/portal/search?q=fhir'))
    expect(res.status).toBe(200)
    expect(res.headers.get('x-request-id')).toBe('rid-1')
  })

  it('repassa q/kind/category válidos ao serviço', async () => {
    await GET(req('https://x.test/api/portal/search?q=oauth&kind=doc&category=Sa%C3%BAde'))
    expect(mockSearch).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'oauth', kind: 'doc', category: 'Saúde' }),
    )
  })

  it('kind inválido vira null', async () => {
    await GET(req('https://x.test/api/portal/search?q=oauth&kind=xpto'))
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ kind: null }))
  })

  it('trunca a query a 200 caracteres', async () => {
    const long = 'a'.repeat(500)
    await GET(req(`https://x.test/api/portal/search?q=${long}`))
    const arg = mockSearch.mock.calls[0]![0]
    expect(arg.q.length).toBe(200)
  })

  it('passa o usuário autenticado adiante', async () => {
    mockUser.mockResolvedValue({ id: 'u1', email: 'a@b.com', roles: [] } as never)
    await GET(req('https://x.test/api/portal/search?q=fhir'))
    expect(mockSearch).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: 'u1' }) }),
    )
  })

  it('502 estruturado quando o serviço lança', async () => {
    mockSearch.mockRejectedValue(new Error('boom'))
    const res = await GET(req('https://x.test/api/portal/search?q=fhir'))
    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body.message).toMatch(/indispon/i)
    expect(body.requestId).toBe('rid-1')
  })

  it('200 com o corpo da resposta da busca', async () => {
    mockSearch.mockResolvedValue({
      query: 'fhir',
      total: 1,
      results: [
        {
          kind: 'doc',
          id: 'd1',
          title: 'FHIR',
          summary: '',
          url: '/docs/fhir',
          categories: [],
          score: 8,
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      facets: { kinds: [{ value: 'doc', count: 1 }], categories: [] },
    })
    const res = await GET(req('https://x.test/api/portal/search?q=fhir'))
    const body = await res.json()
    expect(body.total).toBe(1)
    expect(body.results[0].url).toBe('/docs/fhir')
  })
})
