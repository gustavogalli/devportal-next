import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Bloco 2 — rotas de vocabulários (collection + item). Mock das funções de dados;
// TaxonomyStoreError fica real (importOriginal).

const {
  listTaxonomyVocabulariesMock,
  createTaxonomyVocabularyMock,
  updateTaxonomyVocabularyMock,
  deleteTaxonomyVocabularyMock,
} = vi.hoisted(() => ({
  listTaxonomyVocabulariesMock: vi.fn(),
  createTaxonomyVocabularyMock: vi.fn(),
  updateTaxonomyVocabularyMock: vi.fn(),
  deleteTaxonomyVocabularyMock: vi.fn(),
}))

vi.mock('@/lib/taxonomy/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/taxonomy/store')>()
  return {
    ...actual,
    listTaxonomyVocabularies: listTaxonomyVocabulariesMock,
    createTaxonomyVocabulary: createTaxonomyVocabularyMock,
    updateTaxonomyVocabulary: updateTaxonomyVocabularyMock,
    deleteTaxonomyVocabulary: deleteTaxonomyVocabularyMock,
  }
})

import { GET, POST } from './route'
import { PUT, DELETE } from './[id]/route'
import { TaxonomyStoreError } from '@/lib/taxonomy/store'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }
const devHeaders = { 'x-dev-user-id': 'dev', 'x-dev-user-roles': 'authenticated' }
const VID = '11111111-1111-4111-8111-111111111111'

function req(method: string, body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/taxonomy/vocabularies', {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
}
function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}
const vocab = { id: VID, machineName: 'areas', label: 'Áreas', description: '', createdAt: '', updatedAt: '' }

describe('vocabularies — collection', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    vi.clearAllMocks()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('GET 401 sem auth / 403 não-admin', async () => {
    expect((await GET(req('GET'))).status).toBe(401)
    expect((await GET(req('GET', undefined, devHeaders))).status).toBe(403)
  })

  it('GET 200 lista', async () => {
    listTaxonomyVocabulariesMock.mockResolvedValueOnce([vocab])
    const res = await GET(req('GET', undefined, adminHeaders))
    expect(res.status).toBe(200)
    expect((await res.json()).vocabularies).toHaveLength(1)
  })

  it('POST 201 cria', async () => {
    createTaxonomyVocabularyMock.mockResolvedValueOnce(vocab)
    const res = await POST(req('POST', { label: 'Áreas' }, adminHeaders))
    expect(res.status).toBe(201)
    expect(createTaxonomyVocabularyMock).toHaveBeenCalledWith({ label: 'Áreas' })
  })

  it('POST 422 quando o store reprova', async () => {
    createTaxonomyVocabularyMock.mockRejectedValueOnce(
      new TaxonomyStoreError('Vocabulário inválido.', 422, { label: 'Nome obrigatório.' }),
    )
    const res = await POST(req('POST', {}, adminHeaders))
    expect(res.status).toBe(422)
    expect((await res.json()).errors).toMatchObject({ label: 'Nome obrigatório.' })
  })

  it('POST 400 JSON inválido', async () => {
    const res = await POST(req('POST', '{ bad', adminHeaders))
    expect(res.status).toBe(400)
  })
})

describe('vocabularies — item', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    vi.clearAllMocks()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('PUT 400 id inválido', async () => {
    const res = await PUT(req('PUT', { label: 'X' }, adminHeaders), ctx('bad id'))
    expect(res.status).toBe(400)
  })

  it('PUT 200 edita', async () => {
    updateTaxonomyVocabularyMock.mockResolvedValueOnce({ ...vocab, label: 'Novo' })
    const res = await PUT(req('PUT', { label: 'Novo' }, adminHeaders), ctx(VID))
    expect(res.status).toBe(200)
    expect(updateTaxonomyVocabularyMock).toHaveBeenCalledWith(VID, { label: 'Novo' })
  })

  it('PUT 404 inexistente', async () => {
    updateTaxonomyVocabularyMock.mockRejectedValueOnce(new TaxonomyStoreError('Vocabulário não encontrado.', 404))
    const res = await PUT(req('PUT', { label: 'X' }, adminHeaders), ctx(VID))
    expect(res.status).toBe(404)
  })

  it('DELETE 204 remove', async () => {
    deleteTaxonomyVocabularyMock.mockResolvedValueOnce(undefined)
    const res = await DELETE(req('DELETE', undefined, adminHeaders), ctx(VID))
    expect(res.status).toBe(204)
    expect(deleteTaxonomyVocabularyMock).toHaveBeenCalledWith(VID)
  })

  it('DELETE 401 sem auth', async () => {
    const res = await DELETE(req('DELETE'), ctx(VID))
    expect(res.status).toBe(401)
    expect(deleteTaxonomyVocabularyMock).not.toHaveBeenCalled()
  })
})
