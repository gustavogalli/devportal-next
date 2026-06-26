import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getAdminUsersMock } = vi.hoisted(() => ({
  getAdminUsersMock: vi.fn(),
}))

vi.mock('@/lib/adminService', () => ({
  getAdminUsers: getAdminUsersMock,
}))

import { GET } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

function reqWith(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/users', { headers })
}

const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

describe('GET /api/portal/admin/users', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    getAdminUsersMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('retorna 401 quando sem auth', async () => {
    const response = await GET(reqWith())
    expect(response.status).toBe(401)
    expect(getAdminUsersMock).not.toHaveBeenCalled()
  })

  it('retorna 403 quando autenticado mas não-admin', async () => {
    const response = await GET(
      reqWith({ 'x-dev-user-id': 'partner', 'x-dev-user-roles': 'authenticated' }),
    )
    expect(response.status).toBe(403)
    expect(getAdminUsersMock).not.toHaveBeenCalled()
  })

  it('retorna 200 + inventário quando admin, ecoando x-request-id', async () => {
    getAdminUsersMock.mockResolvedValueOnce({
      users: [{ uid: 1, id: 'u-1', email: 'a@dasa.com.br' }],
      total: 1,
      note: '1 desenvolvedor(es) no inventário.',
    })

    const response = await GET(reqWith({ ...adminHeaders, 'x-request-id': 'req-usr-1' }))

    expect(response.status).toBe(200)
    expect(response.headers.get('x-request-id')).toBe('req-usr-1')
    expect(await response.json()).toMatchObject({ total: 1 })
  })

  it('retorna 502 quando o service falha + propaga requestId no log', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getAdminUsersMock.mockRejectedValueOnce(new Error('Cloud SQL 503'))

    const response = await GET(reqWith({ ...adminHeaders, 'x-request-id': 'req-usr-2' }))

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ message: 'Inventario de pessoas indisponivel.' })
    expect(consoleSpy).toHaveBeenCalledWith(
      '[api/portal/admin/users]',
      'Cloud SQL 503',
      { requestId: 'req-usr-2', userId: 'admin' },
    )
    consoleSpy.mockRestore()
  })
})
