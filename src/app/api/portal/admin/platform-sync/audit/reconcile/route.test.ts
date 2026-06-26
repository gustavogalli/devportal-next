import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { reconcileMock, auditLogMock } = vi.hoisted(() => ({
  reconcileMock: vi.fn(),
  auditLogMock: vi.fn(),
}))

vi.mock('@/lib/platformAudit/reconcile', () => ({
  reconcilePlatformAudit: reconcileMock,
}))
vi.mock('@/lib/auditLog', () => ({ auditLog: auditLogMock }))

import { POST } from './route'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function req(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/platform-sync/audit/reconcile', {
    method: 'POST',
    headers,
  })
}

describe('POST /api/portal/admin/platform-sync/audit/reconcile', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    reconcileMock.mockReset()
    auditLogMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    expect((await POST(req())).status).toBe(401)
    expect(reconcileMock).not.toHaveBeenCalled()
  })

  it('403 não-admin', async () => {
    const r = await POST(req({ 'x-dev-user-id': 'u', 'x-dev-user-roles': 'authenticated' }))
    expect(r.status).toBe(403)
  })

  it('200 reconcilia (source=admin) + audit', async () => {
    reconcileMock.mockResolvedValueOnce({
      message: 'ok',
      runId: 'run-1',
      source: 'admin',
      schemaCreated: false,
      summary: { driftAlerts: 1, qualityGateAlerts: 0, resolvedAlerts: 0, activeAlerts: 1 },
    })
    const r = await POST(req({ ...adminHeaders, 'x-request-id': 'req-r-1' }))
    expect(r.status).toBe(200)
    expect(reconcileMock).toHaveBeenCalledWith('admin')
    expect(r.headers.get('x-request-id')).toBe('req-r-1')
    expect(auditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'admin/platform-sync/audit/reconcile', action: 'execute' }),
    )
  })

  it('502 quando o reconcile falha', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    reconcileMock.mockRejectedValueOnce(new Error('db down'))
    const r = await POST(req(adminHeaders))
    expect(r.status).toBe(502)
    consoleSpy.mockRestore()
  })
})
