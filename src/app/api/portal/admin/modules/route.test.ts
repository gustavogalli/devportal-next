import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { loadMock, saveMock, auditLogMock } = vi.hoisted(() => ({
  loadMock: vi.fn(),
  saveMock: vi.fn(),
  auditLogMock: vi.fn(),
}))

// Mantém o AdminSettingsStoreError REAL (instanceof na rota) e só troca load/save.
vi.mock('@/lib/adminSettingsStore', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/adminSettingsStore')>()
  return {
    ...actual,
    loadAccountApprovalSettings: loadMock,
    saveAccountApprovalSettings: saveMock,
  }
})

vi.mock('@/lib/auditLog', () => ({ auditLog: auditLogMock }))

import { AdminSettingsStoreError } from '@/lib/adminSettingsStore'
import { GET, POST } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function getReq(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/modules', { headers })
}
function postReq(body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/modules', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const defaults = { registrationMode: 'admin_only', verifyMail: true, notifyRegisterAdminCreated: true }

describe('admin/modules route', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    loadMock.mockReset()
    saveMock.mockReset()
    auditLogMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('GET 401 sem auth', async () => {
    const r = await GET(getReq())
    expect(r.status).toBe(401)
    expect(loadMock).not.toHaveBeenCalled()
  })

  it('GET 403 não-admin', async () => {
    const r = await GET(getReq({ 'x-dev-user-id': 'u', 'x-dev-user-roles': 'authenticated' }))
    expect(r.status).toBe(403)
  })

  it('GET 200 devolve accountSettings + nota de módulos out-of-scope', async () => {
    loadMock.mockResolvedValueOnce(defaults)
    const r = await GET(getReq({ ...adminHeaders, 'x-request-id': 'req-m-1' }))
    expect(r.status).toBe(200)
    expect(r.headers.get('x-request-id')).toBe('req-m-1')
    const body = await r.json()
    expect(body.accountSettings).toEqual(defaults)
    expect(body.activeLoginMode).toBe('drupal_email')
    expect(body.modules.note).toMatch(/Drupal/)
    expect(body.modules.enabled).toEqual([])
  })

  it('POST 401 sem auth', async () => {
    const r = await POST(postReq({}))
    expect(r.status).toBe(401)
    expect(saveMock).not.toHaveBeenCalled()
  })

  it('POST 200 salva e devolve payload atualizado + audit', async () => {
    const updated = { registrationMode: 'visitors', verifyMail: false, notifyRegisterAdminCreated: true }
    saveMock.mockResolvedValueOnce(updated)
    const r = await POST(postReq({ registrationMode: 'visitors', verifyMail: false }, adminHeaders))
    expect(r.status).toBe(200)
    expect(saveMock).toHaveBeenCalledWith({ registrationMode: 'visitors', verifyMail: false }, 'admin')
    expect((await r.json()).accountSettings).toEqual(updated)
    expect(auditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'admin/modules', action: 'update' }),
    )
  })

  it('POST aceita envelope { accountSettings }', async () => {
    saveMock.mockResolvedValueOnce(defaults)
    await POST(postReq({ accountSettings: { registrationMode: 'admin_only' } }, adminHeaders))
    expect(saveMock).toHaveBeenCalledWith({ registrationMode: 'admin_only' }, 'admin')
  })

  it('POST 422 quando o store rejeita (validação)', async () => {
    saveMock.mockRejectedValueOnce(
      new AdminSettingsStoreError('Account-settings inválidos.', 422, { registrationMode: 'inválido' }),
    )
    const r = await POST(postReq({ registrationMode: 'x' }, adminHeaders))
    expect(r.status).toBe(422)
    expect((await r.json()).errors).toHaveProperty('registrationMode')
  })

  it('POST 400 body inválido', async () => {
    const r = await POST(
      new Request('http://localhost/api/portal/admin/modules', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...adminHeaders },
        body: '{nope',
      }),
    )
    expect(r.status).toBe(400)
  })
})
