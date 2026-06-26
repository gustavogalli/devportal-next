import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Discovery admin: dry-run (sem mutação) sempre permitido; apply (dryRun=false)
// é bloqueado com 409 pelo service até existir job Node dedicado + autorização.

const { runDiscoveryMock, auditLogMock } = vi.hoisted(() => ({
  runDiscoveryMock: vi.fn(),
  auditLogMock: vi.fn(),
}))

vi.mock('@/lib/adminService', () => ({
  runAdminPlatformSyncDiscovery: runDiscoveryMock,
}))

vi.mock('@/lib/auditLog', () => ({
  auditLog: auditLogMock,
}))

// Usa o AppsServiceError real (classe leve) para que o `instanceof` da rota
// reconheça o erro lançado — mockar a classe quebraria o hoisting do vi.mock.
import { AppsServiceError } from '@/lib/appsService'
import { POST } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

function reqWith(body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/platform-sync/discovery', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

describe('POST /api/portal/admin/platform-sync/discovery', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    runDiscoveryMock.mockReset()
    auditLogMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('retorna 401 quando sem auth', async () => {
    const response = await POST(reqWith({}))
    expect(response.status).toBe(401)
    expect(runDiscoveryMock).not.toHaveBeenCalled()
  })

  it('retorna 403 quando não-admin', async () => {
    const response = await POST(
      reqWith({}, { 'x-dev-user-id': 'partner', 'x-dev-user-roles': 'authenticated' }),
    )
    expect(response.status).toBe(403)
    expect(runDiscoveryMock).not.toHaveBeenCalled()
  })

  it('dry-run por padrão quando body ausente (dryRun=true)', async () => {
    runDiscoveryMock.mockResolvedValueOnce({ mode: 'dry_run', plannedActions: [] })

    const response = await POST(reqWith(undefined, adminHeaders))

    expect(response.status).toBe(200)
    expect(runDiscoveryMock).toHaveBeenCalledWith({ dryRun: true })
  })

  it('dry-run por padrão quando body é JSON inválido', async () => {
    runDiscoveryMock.mockResolvedValueOnce({ mode: 'dry_run', plannedActions: [] })

    const response = await POST(
      new Request('http://localhost/api/portal/admin/platform-sync/discovery', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...adminHeaders },
        body: '{not-json',
      }),
    )

    expect(response.status).toBe(200)
    expect(runDiscoveryMock).toHaveBeenCalledWith({ dryRun: true })
  })

  it('retorna 200 + payload em dry-run explícito + audit', async () => {
    runDiscoveryMock.mockResolvedValueOnce({ mode: 'dry_run', plannedActions: [] })

    const response = await POST(reqWith({ dryRun: true }, { ...adminHeaders, 'x-request-id': 'req-d-1' }))

    expect(response.status).toBe(200)
    expect(response.headers.get('x-request-id')).toBe('req-d-1')
    expect(await response.json()).toEqual({ mode: 'dry_run', plannedActions: [] })
    expect(auditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'admin/platform-sync/discovery', action: 'execute' }),
    )
  })

  it('repassa dryRun=false e mapeia o 409 do service (apply bloqueado)', async () => {
    runDiscoveryMock.mockRejectedValueOnce(
      new AppsServiceError('Mutacao bloqueada.', 409),
    )

    const response = await POST(reqWith({ dryRun: false }, adminHeaders))

    expect(runDiscoveryMock).toHaveBeenCalledWith({ dryRun: false })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual(
      expect.objectContaining({ message: 'Mutacao bloqueada.' }),
    )
  })

  it('retorna 502 em erro inesperado do service', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    runDiscoveryMock.mockRejectedValueOnce(new Error('Apigee down'))

    const response = await POST(reqWith({ dryRun: true }, adminHeaders))

    expect(response.status).toBe(502)
    consoleSpy.mockRestore()
  })
})
