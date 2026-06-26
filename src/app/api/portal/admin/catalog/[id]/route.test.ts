import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getAdminCatalogItemMock, updateAdminCatalogItemMock } = vi.hoisted(() => ({
  getAdminCatalogItemMock: vi.fn(),
  updateAdminCatalogItemMock: vi.fn(),
}))

vi.mock('@/lib/adminService', () => ({
  getAdminCatalogItem: getAdminCatalogItemMock,
  updateAdminCatalogItem: updateAdminCatalogItemMock,
}))

import { POST } from './route'
import { ApiDocsStoreError } from '@/lib/apiDocsStore'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function postReq(id: string, body: unknown, headers: Record<string, string> = adminHeaders): Request {
  return new Request(`http://localhost/api/portal/admin/catalog/${id}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}

describe('POST /api/portal/admin/catalog/[id] (update)', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    getAdminCatalogItemMock.mockReset()
    updateAdminCatalogItemMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const response = await POST(postReq('42', { title: 'x' }, {}), ctx('42'))
    expect(response.status).toBe(401)
    expect(updateAdminCatalogItemMock).not.toHaveBeenCalled()
  })

  it('400 quando id inválido', async () => {
    const response = await POST(postReq('abc', { title: 'x' }), ctx('abc'))
    expect(response.status).toBe(400)
    expect(updateAdminCatalogItemMock).not.toHaveBeenCalled()
  })

  it('200 atualiza e devolve o item', async () => {
    updateAdminCatalogItemMock.mockResolvedValueOnce({ id: '42', slug: 'pets', isPublished: true, version: 2 })
    const response = await POST(postReq('42', { summary: 'novo' }), ctx('42'))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.version).toBe(2)
    expect(updateAdminCatalogItemMock).toHaveBeenCalledWith('42', { summary: 'novo' }, 'admin')
  })

  it('404 quando o item não existe', async () => {
    updateAdminCatalogItemMock.mockRejectedValueOnce(new ApiDocsStoreError('API Doc nao encontrado.', 404))
    const response = await POST(postReq('42', { summary: 'x' }), ctx('42'))
    expect(response.status).toBe(404)
  })

  it('422 quando o quality gate bloqueia', async () => {
    updateAdminCatalogItemMock.mockRejectedValueOnce(
      new ApiDocsStoreError('Quality gate de publicacao falhou.', 422, { spec: 'schemas ausentes' }),
    )
    const response = await POST(postReq('42', { isPublished: true }), ctx('42'))
    expect(response.status).toBe(422)
    expect((await response.json()).errors).toEqual({ spec: 'schemas ausentes' })
  })
})
