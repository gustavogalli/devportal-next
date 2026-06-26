import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// CMS Increment 2 — rota de item de conteúdo editorial admin.
// GET (inclui rascunho) · PUT (patch parcial, inclui publish/unpublish via status) · DELETE.

const { getContentByIdMock, updateContentMock, deleteContentMock } = vi.hoisted(() => ({
  getContentByIdMock: vi.fn(),
  updateContentMock: vi.fn(),
  deleteContentMock: vi.fn(),
}))

vi.mock('@/lib/content/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/content/store')>()
  return {
    ...actual,
    getContentById: getContentByIdMock,
    updateContent: updateContentMock,
    deleteContent: deleteContentMock,
  }
})

import { GET, PUT, DELETE } from './route'
import { ContentStoreError, type ContentItem } from '@/lib/content/store'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}
function getReq(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/content/c-1', { headers })
}
function bodyReq(method: 'PUT' | 'DELETE', body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/content/c-1', {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
}
function item(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'c-1',
    type: 'post',
    slug: 'ola',
    title: 'Olá',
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

describe('content/[id] route', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    getContentByIdMock.mockReset()
    updateContentMock.mockReset()
    deleteContentMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  describe('GET', () => {
    it('401 sem auth', async () => {
      const res = await GET(getReq(), ctx('c-1'))
      expect(res.status).toBe(401)
    })
    it('403 não-admin', async () => {
      const res = await GET(getReq({ 'x-dev-user-id': 'd', 'x-dev-user-roles': 'authenticated' }), ctx('c-1'))
      expect(res.status).toBe(403)
    })
    it('400 id inválido', async () => {
      const res = await GET(getReq(adminHeaders), ctx('bad id!'))
      expect(res.status).toBe(400)
      expect(getContentByIdMock).not.toHaveBeenCalled()
    })
    it('404 quando não existe', async () => {
      getContentByIdMock.mockResolvedValueOnce(null)
      const res = await GET(getReq(adminHeaders), ctx('c-1'))
      expect(res.status).toBe(404)
    })
    it('200 com o item', async () => {
      getContentByIdMock.mockResolvedValueOnce(item())
      const res = await GET(getReq({ ...adminHeaders, 'x-request-id': 'rg' }), ctx('c-1'))
      expect(res.status).toBe(200)
      expect(res.headers.get('x-request-id')).toBe('rg')
      expect(await res.json()).toMatchObject({ id: 'c-1' })
    })
  })

  describe('PUT', () => {
    it('401 sem auth', async () => {
      const res = await PUT(bodyReq('PUT', { title: 'X' }), ctx('c-1'))
      expect(res.status).toBe(401)
    })
    it('400 id inválido', async () => {
      const res = await PUT(bodyReq('PUT', { title: 'X' }, adminHeaders), ctx('bad id!'))
      expect(res.status).toBe(400)
    })
    it('200 atualiza (patch parcial)', async () => {
      updateContentMock.mockResolvedValueOnce(item({ title: 'Editado' }))
      const res = await PUT(bodyReq('PUT', { title: 'Editado' }, adminHeaders), ctx('c-1'))
      expect(res.status).toBe(200)
      expect(updateContentMock).toHaveBeenCalledWith('c-1', { title: 'Editado' })
      expect(await res.json()).toMatchObject({ title: 'Editado' })
    })
    it('200 publica via status', async () => {
      updateContentMock.mockResolvedValueOnce(item({ status: 'published', publishedAt: '2026-06-25T01:00:00.000Z' }))
      const res = await PUT(bodyReq('PUT', { status: 'published' }, adminHeaders), ctx('c-1'))
      expect(res.status).toBe(200)
      expect(updateContentMock).toHaveBeenCalledWith('c-1', { status: 'published' })
    })
    it('404 quando o store não acha', async () => {
      updateContentMock.mockRejectedValueOnce(new ContentStoreError('Conteúdo não encontrado.', 404))
      const res = await PUT(bodyReq('PUT', { title: 'X' }, adminHeaders), ctx('c-1'))
      expect(res.status).toBe(404)
    })
    it('422 + errors quando inválido', async () => {
      updateContentMock.mockRejectedValueOnce(
        new ContentStoreError('Conteúdo inválido.', 422, { title: 'Título obrigatório.' }),
      )
      const res = await PUT(bodyReq('PUT', { title: '' }, adminHeaders), ctx('c-1'))
      expect(res.status).toBe(422)
      expect(await res.json()).toMatchObject({ errors: { title: 'Título obrigatório.' } })
    })
    it('400 JSON inválido', async () => {
      const res = await PUT(bodyReq('PUT', '{ not json', adminHeaders), ctx('c-1'))
      expect(res.status).toBe(400)
      expect(updateContentMock).not.toHaveBeenCalled()
    })
  })

  describe('DELETE', () => {
    it('401 sem auth', async () => {
      const res = await DELETE(bodyReq('DELETE', undefined), ctx('c-1'))
      expect(res.status).toBe(401)
    })
    it('400 id inválido', async () => {
      const res = await DELETE(bodyReq('DELETE', undefined, adminHeaders), ctx('bad id!'))
      expect(res.status).toBe(400)
    })
    it('204 ao excluir', async () => {
      deleteContentMock.mockResolvedValueOnce(undefined)
      const res = await DELETE(bodyReq('DELETE', undefined, { ...adminHeaders, 'x-request-id': 'rd' }), ctx('c-1'))
      expect(res.status).toBe(204)
      expect(res.headers.get('x-request-id')).toBe('rd')
      expect(deleteContentMock).toHaveBeenCalledWith('c-1')
    })
    it('404 quando não existe', async () => {
      deleteContentMock.mockRejectedValueOnce(new ContentStoreError('Conteúdo não encontrado.', 404))
      const res = await DELETE(bodyReq('DELETE', undefined, adminHeaders), ctx('c-1'))
      expect(res.status).toBe(404)
    })
  })
})
