import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Bloco 2 — rotas de termos (collection + item). Mock das funções de dados;
// TaxonomyStoreError fica real (importOriginal).

const { listTaxonomyTermsMock, createTaxonomyTermMock, updateTaxonomyTermMock, deleteTaxonomyTermMock } =
  vi.hoisted(() => ({
    listTaxonomyTermsMock: vi.fn(),
    createTaxonomyTermMock: vi.fn(),
    updateTaxonomyTermMock: vi.fn(),
    deleteTaxonomyTermMock: vi.fn(),
  }))

vi.mock('@/lib/taxonomy/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/taxonomy/store')>()
  return {
    ...actual,
    listTaxonomyTerms: listTaxonomyTermsMock,
    createTaxonomyTerm: createTaxonomyTermMock,
    updateTaxonomyTerm: updateTaxonomyTermMock,
    deleteTaxonomyTerm: deleteTaxonomyTermMock,
  }
})

import { GET, POST } from './route'
import { PUT, DELETE } from './[id]/route'
import { TaxonomyStoreError } from '@/lib/taxonomy/store'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }
const VID = '11111111-1111-4111-8111-111111111111'
const TID = '22222222-2222-4222-8222-222222222222'

function req(url: string, method: string, body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
}
function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}
const term = {
  id: TID, vocabularyId: VID, parentId: null, name: 'Saúde', slug: 'saude',
  description: '', weight: 0, createdAt: '', updatedAt: '',
}

describe('terms — collection', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    vi.clearAllMocks()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('GET 200 filtra por ?vocabulary=', async () => {
    listTaxonomyTermsMock.mockResolvedValueOnce([term])
    const res = await GET(req(`/x?vocabulary=${VID}`, 'GET', undefined, adminHeaders))
    expect(res.status).toBe(200)
    expect(listTaxonomyTermsMock).toHaveBeenCalledWith(VID)
  })

  it('GET 400 vocabulary inválido', async () => {
    const res = await GET(req('/x?vocabulary=bad id', 'GET', undefined, adminHeaders))
    expect(res.status).toBe(400)
    expect(listTaxonomyTermsMock).not.toHaveBeenCalled()
  })

  it('POST 201 cria', async () => {
    createTaxonomyTermMock.mockResolvedValueOnce(term)
    const res = await POST(req('/x', 'POST', { vocabularyId: VID, name: 'Saúde' }, adminHeaders))
    expect(res.status).toBe(201)
    expect(createTaxonomyTermMock).toHaveBeenCalledWith({ vocabularyId: VID, name: 'Saúde' })
  })

  it('POST 422 ciclo/parent inválido (TaxonomyStoreError)', async () => {
    createTaxonomyTermMock.mockRejectedValueOnce(
      new TaxonomyStoreError('Termo-pai não encontrado.', 422, { parentId: 'Pai inexistente.' }),
    )
    const res = await POST(req('/x', 'POST', { vocabularyId: VID, name: 'X', parentId: 'ghost' }, adminHeaders))
    expect(res.status).toBe(422)
  })

  it('GET 401 sem auth', async () => {
    expect((await GET(req('/x', 'GET'))).status).toBe(401)
  })
})

describe('terms — item', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    vi.clearAllMocks()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('PUT 200 move de pai', async () => {
    updateTaxonomyTermMock.mockResolvedValueOnce({ ...term, parentId: 'p1' })
    const res = await PUT(req('/x', 'PUT', { parentId: 'p1' }, adminHeaders), ctx(TID))
    expect(res.status).toBe(200)
    expect(updateTaxonomyTermMock).toHaveBeenCalledWith(TID, { parentId: 'p1' })
  })

  it('PUT 422 ciclo', async () => {
    updateTaxonomyTermMock.mockRejectedValueOnce(new TaxonomyStoreError('Hierarquia cria um ciclo.', 422))
    const res = await PUT(req('/x', 'PUT', { parentId: TID }, adminHeaders), ctx(TID))
    expect(res.status).toBe(422)
  })

  it('DELETE 204 remove', async () => {
    deleteTaxonomyTermMock.mockResolvedValueOnce(undefined)
    const res = await DELETE(req('/x', 'DELETE', undefined, adminHeaders), ctx(TID))
    expect(res.status).toBe(204)
  })

  it('PUT 400 id inválido', async () => {
    const res = await PUT(req('/x', 'PUT', { name: 'X' }, adminHeaders), ctx('bad id'))
    expect(res.status).toBe(400)
  })
})
