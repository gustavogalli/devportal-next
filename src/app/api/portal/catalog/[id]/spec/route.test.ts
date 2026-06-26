import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getCatalogItemSpecMock } = vi.hoisted(() => ({
  getCatalogItemSpecMock: vi.fn(),
}))

vi.mock('@/lib/catalogService', () => ({
  getCatalogItemSpec: getCatalogItemSpecMock,
}))

import { GET } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

function reqWith(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/catalog/42/spec', { headers })
}

function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}

describe('GET /api/portal/catalog/[id]/spec', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    getCatalogItemSpecMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem autenticação', async () => {
    const response = await GET(reqWith(), ctx('42'))
    expect(response.status).toBe(401)
    expect(getCatalogItemSpecMock).not.toHaveBeenCalled()
  })

  it('400 quando id não é nid', async () => {
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('abc'))
    expect(response.status).toBe(400)
  })

  it('404 quando sem spec/sem acesso', async () => {
    getCatalogItemSpecMock.mockResolvedValueOnce(null)
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('42'))
    expect(response.status).toBe(404)
  })

  it('200 devolve a spec crua com content-type', async () => {
    getCatalogItemSpecMock.mockResolvedValueOnce({ spec: '{"openapi":"3.0.0"}', contentType: 'application/json' })
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('42'))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('cache-control')).toMatch(/no-store/)
    expect(await response.text()).toBe('{"openapi":"3.0.0"}')
  })

  it('502 quando o serviço lança', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getCatalogItemSpecMock.mockRejectedValueOnce(new Error('boom'))
    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }), ctx('42'))
    expect(response.status).toBe(502)
    consoleSpy.mockRestore()
  })
})
