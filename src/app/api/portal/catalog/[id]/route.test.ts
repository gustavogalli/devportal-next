import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getCatalogItemDetailMock } = vi.hoisted(() => ({
  getCatalogItemDetailMock: vi.fn(),
}))

vi.mock('@/lib/catalogService', () => ({
  getCatalogItemDetail: getCatalogItemDetailMock,
}))

import { GET } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

function reqWith(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/catalog/42', { headers })
}

function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}

describe('GET /api/portal/catalog/[id]', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    getCatalogItemDetailMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem autenticação', async () => {
    const response = await GET(reqWith(), ctx('42'))
    expect(response.status).toBe(401)
    expect(getCatalogItemDetailMock).not.toHaveBeenCalled()
  })

  it('400 quando id não é nid', async () => {
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('abc'))
    expect(response.status).toBe(400)
    expect(getCatalogItemDetailMock).not.toHaveBeenCalled()
  })

  it('404 quando o detalhe é null', async () => {
    getCatalogItemDetailMock.mockResolvedValueOnce(null)
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('42'))
    expect(response.status).toBe(404)
  })

  it('200 com o detalhe (bodyHtml + spec_meta)', async () => {
    getCatalogItemDetailMock.mockResolvedValueOnce({
      id: '42',
      slug: 'pets-api',
      bodyHtml: '<p>x</p>',
      openapi: '3.0.0',
      operations: [{ operationId: 'listPets' }],
    })
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('42'))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toMatch(/no-store/)
    const body = await response.json()
    expect(body.id).toBe('42')
    expect(body.bodyHtml).toBe('<p>x</p>')
    expect(body.operations[0].operationId).toBe('listPets')
  })

  it('502 quando o serviço lança, propagando requestId', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getCatalogItemDetailMock.mockRejectedValueOnce(new Error('boom'))
    const response = await GET(
      reqWith({ 'x-dev-user-id': 'do_silva', 'x-request-id': 'req-1' }),
      ctx('42'),
    )
    expect(response.status).toBe(502)
    expect(consoleSpy).toHaveBeenCalledWith(
      '[api/portal/catalog/[id]]',
      'boom',
      { requestId: 'req-1', userId: 'do_silva', id: '42' },
    )
    consoleSpy.mockRestore()
  })
})
