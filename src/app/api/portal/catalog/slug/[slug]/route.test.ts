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
  return new Request('http://localhost/api/portal/catalog/slug/pets-api', { headers })
}

function ctx(slug: string) {
  return { params: Promise.resolve({ slug }) }
}

describe('GET /api/portal/catalog/slug/[slug]', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    getCatalogItemDetailMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem autenticação', async () => {
    const response = await GET(reqWith(), ctx('pets-api'))
    expect(response.status).toBe(401)
    expect(getCatalogItemDetailMock).not.toHaveBeenCalled()
  })

  it('400 quando o slug é inválido', async () => {
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('slug invalido'))
    expect(response.status).toBe(400)
    expect(getCatalogItemDetailMock).not.toHaveBeenCalled()
  })

  it('404 quando o detalhe é null', async () => {
    getCatalogItemDetailMock.mockResolvedValueOnce(null)
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('pets-api'))
    expect(response.status).toBe(404)
  })

  it('200 com o detalhe e repassa o slug ao serviço', async () => {
    getCatalogItemDetailMock.mockResolvedValueOnce({ id: '42', slug: 'pets-api', bodyHtml: '<p>x</p>' })
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('pets-api'))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.slug).toBe('pets-api')
    expect(getCatalogItemDetailMock).toHaveBeenCalledWith(expect.anything(), 'pets-api')
  })

  it('502 quando o serviço lança, propagando requestId', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getCatalogItemDetailMock.mockRejectedValueOnce(new Error('boom'))
    const response = await GET(
      reqWith({ 'x-dev-user-id': 'do_silva', 'x-request-id': 'req-9' }),
      ctx('pets-api'),
    )
    expect(response.status).toBe(502)
    expect(consoleSpy).toHaveBeenCalledWith(
      '[api/portal/catalog/slug/[slug]]',
      'boom',
      { requestId: 'req-9', userId: 'do_silva', slug: 'pets-api' },
    )
    consoleSpy.mockRestore()
  })
})
