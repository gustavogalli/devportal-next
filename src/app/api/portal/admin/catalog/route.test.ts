// @vitest-environment node
// Env node: o teste multipart usa request.formData() do undici (incompatível
// com o File global do jsdom).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getAdminCatalogListMock, createAdminCatalogItemMock } = vi.hoisted(() => ({
  getAdminCatalogListMock: vi.fn(),
  createAdminCatalogItemMock: vi.fn(),
}))

vi.mock('@/lib/adminService', () => ({
  getAdminCatalogList: getAdminCatalogListMock,
  createAdminCatalogItem: createAdminCatalogItemMock,
}))

import { GET, POST } from './route'
import { ApiDocsStoreError } from '@/lib/apiDocsStore'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function postReq(body: unknown, headers: Record<string, string> = adminHeaders): Request {
  return new Request('http://localhost/api/portal/admin/catalog', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

describe('POST /api/portal/admin/catalog (create)', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    getAdminCatalogListMock.mockReset()
    createAdminCatalogItemMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const response = await POST(postReq({ title: 'x' }, {}))
    expect(response.status).toBe(401)
    expect(createAdminCatalogItemMock).not.toHaveBeenCalled()
  })

  it('403 quando autenticado mas não-admin', async () => {
    const response = await POST(postReq({ title: 'x' }, { 'x-dev-user-id': 'joe' }))
    expect(response.status).toBe(403)
  })

  it('400 quando JSON inválido', async () => {
    const req = new Request('http://localhost/api/portal/admin/catalog', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders },
      body: '{not json',
    })
    const response = await POST(req)
    expect(response.status).toBe(400)
  })

  it('201 cria e devolve o item', async () => {
    createAdminCatalogItemMock.mockResolvedValueOnce({ id: '1000', slug: 'nova-api', isPublished: false })
    const response = await POST(postReq({ title: 'Nova API', slug: 'nova-api' }))
    expect(response.status).toBe(201)
    const body = await response.json()
    expect(body.id).toBe('1000')
    expect(createAdminCatalogItemMock).toHaveBeenCalledWith({ title: 'Nova API', slug: 'nova-api' }, 'admin')
  })

  it('422 quando o quality gate bloqueia a publicação (propaga errors)', async () => {
    createAdminCatalogItemMock.mockRejectedValueOnce(
      new ApiDocsStoreError('Quality gate de publicacao falhou.', 422, { spec: 'security ausente' }),
    )
    const response = await POST(postReq({ title: 'X', slug: 'x', isPublished: true }))
    expect(response.status).toBe(422)
    const body = await response.json()
    expect(body.errors).toEqual({ spec: 'security ausente' })
  })

  it('500 em erro genérico', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    createAdminCatalogItemMock.mockRejectedValueOnce(new Error('boom'))
    const response = await POST(postReq({ title: 'X', slug: 'x' }))
    expect(response.status).toBe(500)
    consoleSpy.mockRestore()
  })

  it('GET segue listando', async () => {
    getAdminCatalogListMock.mockResolvedValueOnce({ items: [] })
    const response = await GET(new Request('http://localhost/api/portal/admin/catalog', { headers: adminHeaders }))
    expect(response.status).toBe(200)
  })

  it('aceita multipart/form-data com arquivo de spec', async () => {
    createAdminCatalogItemMock.mockResolvedValueOnce({ id: '1001', slug: 'multipart-api', isPublished: false })
    const boundary = '----wfroute'
    const rawBody = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="title"',
      '',
      'Multipart API',
      `--${boundary}`,
      'Content-Disposition: form-data; name="slug"',
      '',
      'multipart-api',
      `--${boundary}`,
      'Content-Disposition: form-data; name="spec"; filename="o.json"',
      'Content-Type: application/json',
      '',
      '{"openapi":"3.0.0","paths":{}}',
      `--${boundary}--`,
      '',
    ].join('\r\n')
    const req = new Request('http://localhost/api/portal/admin/catalog', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-type': `multipart/form-data; boundary=${boundary}` },
      body: rawBody,
    })
    const response = await POST(req)
    expect(response.status).toBe(201)
    expect(createAdminCatalogItemMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Multipart API',
        slug: 'multipart-api',
        openapiSpec: '{"openapi":"3.0.0","paths":{}}',
      }),
      'admin',
    )
  })
})
