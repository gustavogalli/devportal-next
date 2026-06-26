import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Regressão Cat. 2 (typecheck 2026-06-19): a rota chamava `adminGate(request)`
// sem `await`, então `gate` era a Promise (AdminGateAsyncResult) e `gate.ok`
// virava `undefined` → `!gate.ok` truthy → `return gate.response` (undefined).
// Bug de runtime latente além do erro de tipo. Estes testes travam o contrato.

const { getAdminOverviewMock } = vi.hoisted(() => ({
  getAdminOverviewMock: vi.fn(),
}))

vi.mock('@/lib/adminService', () => ({
  getAdminOverview: getAdminOverviewMock,
}))

import { GET } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

function reqWith(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/overview', { headers })
}

const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

describe('GET /api/portal/admin/overview', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    getAdminOverviewMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('retorna 401 quando sem auth (gate.response resolvido, não Promise)', async () => {
    const response = await GET(reqWith())
    expect(response.status).toBe(401)
    expect(getAdminOverviewMock).not.toHaveBeenCalled()
  })

  it('retorna 403 quando autenticado mas não-admin', async () => {
    const response = await GET(
      reqWith({ 'x-dev-user-id': 'partner', 'x-dev-user-roles': 'authenticated' }),
    )
    expect(response.status).toBe(403)
    expect(getAdminOverviewMock).not.toHaveBeenCalled()
  })

  it('retorna 200 + overview quando admin, ecoando x-request-id', async () => {
    getAdminOverviewMock.mockResolvedValueOnce({ users: 18, products: 6 })

    const response = await GET(reqWith({ ...adminHeaders, 'x-request-id': 'req-ov-1' }))

    expect(response.status).toBe(200)
    expect(response.headers.get('x-request-id')).toBe('req-ov-1')
    expect(await response.json()).toEqual({ users: 18, products: 6 })
  })

  it('retorna 502 quando o service falha + propaga requestId no log', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getAdminOverviewMock.mockRejectedValueOnce(new Error('Drupal 503'))

    const response = await GET(reqWith({ ...adminHeaders, 'x-request-id': 'req-ov-2' }))

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ message: 'Painel admin indisponivel.' })
    expect(consoleSpy).toHaveBeenCalledWith(
      '[api/portal/admin/overview]',
      'Drupal 503',
      { requestId: 'req-ov-2', userId: 'admin' },
    )
    consoleSpy.mockRestore()
  })
})
