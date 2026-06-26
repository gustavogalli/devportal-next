import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { listSelfServiceProductsMock } = vi.hoisted(() => ({
  listSelfServiceProductsMock: vi.fn(),
}))

vi.mock('@/lib/productsService', () => ({
  listSelfServiceProducts: listSelfServiceProductsMock,
}))

import { GET } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

function reqWith(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/products', { headers })
}

describe('GET /api/portal/products', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    listSelfServiceProductsMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('retorna 401 quando sem header X-Dev-User-Id (sem auth)', async () => {
    const response = await GET(reqWith())
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ message: 'Autenticacao obrigatoria.' })
    expect(listSelfServiceProductsMock).not.toHaveBeenCalled()
  })

  it('retorna 401 em produção mesmo com X-Dev-User-Id (auth stub não vale em prod)', async () => {
    mutableEnv.NODE_ENV = 'production'
    const response = await GET(reqWith({ 'x-dev-user-id': 'alice' }))
    expect(response.status).toBe(401)
    expect(listSelfServiceProductsMock).not.toHaveBeenCalled()
  })

  it('retorna 200 + payload {items, accessPolicy} quando autenticado em dev', async () => {
    listSelfServiceProductsMock.mockResolvedValueOnce({
      items: [
        {
          id: 'p1',
          label: 'Public Prod',
          description: '',
          approvalType: 'auto',
          access: 'public',
          environment: 'HML',
          status: 'published',
          owner: 'Portal DASA',
          updatedAt: '',
          linkedApis: [],
          policies: [],
          quotas: [],
        },
      ],
      accessPolicy: {
        enabled: false,
        bypass: true,
        message: 'stub',
        allowedProducts: [],
        allowedApiSlugs: [],
      },
    })

    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }))

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toMatch(/no-store/)
    const body = await response.json()
    expect(body.items).toHaveLength(1)
    expect(body.items[0].id).toBe('p1')
    expect(body.accessPolicy.bypass).toBe(true)
  })

  it('retorna 502 quando Apigee falha + propaga requestId no log estruturado', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listSelfServiceProductsMock.mockRejectedValueOnce(new Error('Apigee 503'))

    const response = await GET(
      reqWith({ 'x-dev-user-id': 'do_silva', 'x-request-id': 'req-abc-123' }),
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ message: 'Products indisponiveis.' })
    // BUG #5 review: confirma correlation ID propagado.
    expect(consoleSpy).toHaveBeenCalledWith(
      '[api/portal/products]',
      'Apigee 503',
      { requestId: 'req-abc-123', userId: 'do_silva' },
    )
    consoleSpy.mockRestore()
  })

  it('faz wrap de rejection não-Error', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listSelfServiceProductsMock.mockRejectedValueOnce('cabum')

    const response = await GET(reqWith({ 'x-dev-user-id': 'do_silva' }))
    expect(response.status).toBe(502)
    expect(consoleSpy).toHaveBeenCalled()
    consoleSpy.mockRestore()
  })
})
