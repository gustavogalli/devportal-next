import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Leitura agregada do registry/inventário/drift/quality (read-only) — porta o
// antigo painel de Platform Sync para um payload Node sem mutação Apigee/Drupal.

const { getAdminPlatformSyncMock, auditLogMock } = vi.hoisted(() => ({
  getAdminPlatformSyncMock: vi.fn(),
  auditLogMock: vi.fn(),
}))

vi.mock('@/lib/adminService', () => ({
  getAdminPlatformSync: getAdminPlatformSyncMock,
}))

vi.mock('@/lib/auditLog', () => ({
  auditLog: auditLogMock,
}))

import { GET } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

function reqWith(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/platform-sync', { headers })
}

const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

describe('GET /api/portal/admin/platform-sync', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    getAdminPlatformSyncMock.mockReset()
    auditLogMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('retorna 401 quando sem auth (gate resolvido, não Promise)', async () => {
    const response = await GET(reqWith())
    expect(response.status).toBe(401)
    expect(getAdminPlatformSyncMock).not.toHaveBeenCalled()
  })

  it('retorna 403 quando autenticado mas não-admin', async () => {
    const response = await GET(
      reqWith({ 'x-dev-user-id': 'partner', 'x-dev-user-roles': 'authenticated' }),
    )
    expect(response.status).toBe(403)
    expect(getAdminPlatformSyncMock).not.toHaveBeenCalled()
  })

  it('retorna 200 + payload quando admin, ecoando x-request-id + audit', async () => {
    getAdminPlatformSyncMock.mockResolvedValueOnce({ hub: 'next-bff', drift: { status: 'clean' } })

    const response = await GET(reqWith({ ...adminHeaders, 'x-request-id': 'req-ps-1' }))

    expect(response.status).toBe(200)
    expect(response.headers.get('x-request-id')).toBe('req-ps-1')
    expect(await response.json()).toEqual({ hub: 'next-bff', drift: { status: 'clean' } })
    expect(auditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'admin/platform-sync', action: 'read', userId: 'admin' }),
    )
  })

  it('retorna 502 quando o service falha', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getAdminPlatformSyncMock.mockRejectedValueOnce(new Error('Apigee 403'))

    const response = await GET(reqWith({ ...adminHeaders, 'x-request-id': 'req-ps-2' }))

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      message: 'Platform sync indisponivel.',
      requestId: 'req-ps-2',
    })
    consoleSpy.mockRestore()
  })
})
