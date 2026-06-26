import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { listApiProductsMock } = vi.hoisted(() => ({ listApiProductsMock: vi.fn() }))

vi.mock('@/lib/apigee', () => ({ listApiProducts: listApiProductsMock }))

import { GET } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

describe('GET /api/spike/apigee/products', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    listApiProductsMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('retorna 404 em produção (gating de segurança)', async () => {
    mutableEnv.NODE_ENV = 'production'

    const response = await GET()

    expect(response.status).toBe(404)
    expect(listApiProductsMock).not.toHaveBeenCalled()
  })

  it('retorna 200 + nomes dos products em dev (response shape Apigee real)', async () => {
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        { name: 'token-service-product', displayName: 'Token Service' },
        { name: 'vinc-interop-api-exams-product' },
      ],
    })

    const response = await GET()
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.ok).toBe(true)
    expect(body.count).toBe(2)
    expect(body.productNames).toEqual([
      'token-service-product',
      'vinc-interop-api-exams-product',
    ])
  })

  it('retorna 502 + hint quando Apigee falha', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listApiProductsMock.mockRejectedValueOnce(new Error('403 PERMISSION_DENIED'))

    const response = await GET()
    expect(response.status).toBe(502)
    const body = await response.json()
    expect(body.ok).toBe(false)
    expect(body.error).toMatch(/PERMISSION_DENIED/)
    expect(body.hint).toMatch(/roles\/apigee\.environmentAdmin/)
    consoleSpy.mockRestore()
  })

  it('faz wrap de rejection não-Error em String', async () => {
    // Cobre o branch `err instanceof Error ? err.message : String(err)`.
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listApiProductsMock.mockRejectedValueOnce('plain-string-rejection')

    const response = await GET()
    expect(response.status).toBe(502)
    const body = await response.json()
    expect(body.error).toBe('plain-string-rejection')
    consoleSpy.mockRestore()
  })
})
