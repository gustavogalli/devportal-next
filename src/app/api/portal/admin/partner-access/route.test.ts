import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getMock, saveMock, auditLogMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  saveMock: vi.fn(),
  auditLogMock: vi.fn(),
}))

vi.mock('@/lib/adminService', () => ({
  getAdminPartnerAccess: getMock,
  saveAdminPartnerAccessAction: saveMock,
}))
vi.mock('@/lib/auditLog', () => ({ auditLog: auditLogMock }))

import { AppsServiceError } from '@/lib/appsService'
import { GET, POST } from './route'

const mutableEnv = process.env as Record<string, string | undefined>

const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function getReq(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/partner-access', { headers })
}
function postReq(body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/partner-access', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('admin/partner-access route', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    getMock.mockReset()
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
    expect(getMock).not.toHaveBeenCalled()
  })

  it('GET 403 não-admin', async () => {
    const r = await GET(getReq({ 'x-dev-user-id': 'u', 'x-dev-user-roles': 'authenticated' }))
    expect(r.status).toBe(403)
  })

  it('GET 200 devolve o payload do partner-access', async () => {
    getMock.mockResolvedValueOnce({ config: { domains: {} }, pendingApprovals: [], pendingApprovalsNote: '' })
    const r = await GET(getReq({ ...adminHeaders, 'x-request-id': 'req-pa-1' }))
    expect(r.status).toBe(200)
    expect(r.headers.get('x-request-id')).toBe('req-pa-1')
    expect(r.headers.get('Cache-Control')).toContain('no-store')
  })

  it('GET 502 quando o service lança (DB indisponível) — corpo estruturado + no-store', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getMock.mockRejectedValueOnce(new Error('Cloud SQL caiu'))
    const r = await GET(getReq({ ...adminHeaders, 'x-request-id': 'req-pa-2' }))
    expect(r.status).toBe(502)
    const body = await r.json()
    expect(body.requestId).toBe('req-pa-2')
    expect(typeof body.message).toBe('string')
    expect(r.headers.get('Cache-Control')).toContain('no-store')
    consoleSpy.mockRestore()
  })

  it('POST 401 sem auth', async () => {
    const r = await POST(postReq({}))
    expect(r.status).toBe(401)
    expect(saveMock).not.toHaveBeenCalled()
  })

  it('POST 200 salva e devolve resultado + audit', async () => {
    const result = {
      message: 'Matriz dominio/grupo salva no Cloud SQL.',
      config: { domains: { 'x.com.br': {} }, roles: {} },
      durability: 'cloud_sql' as const,
    }
    saveMock.mockResolvedValueOnce(result)
    const r = await POST(postReq({ config: { domains: { 'x.com.br': {} } } }, adminHeaders))
    expect(r.status).toBe(200)
    expect(saveMock).toHaveBeenCalledWith({ config: { domains: { 'x.com.br': {} } } }, 'admin')
    expect((await r.json()).durability).toBe('cloud_sql')
    expect(auditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'admin/partner-access', action: 'update' }),
    )
  })

  it('POST 422 quando a validação rejeita (AppsServiceError com errors)', async () => {
    saveMock.mockRejectedValueOnce(
      new AppsServiceError('Validacao Zod do partner-access falhou.', 422, { access: 'inválido' }),
    )
    const r = await POST(postReq({ config: {} }, adminHeaders))
    expect(r.status).toBe(422)
    expect((await r.json()).errors).toHaveProperty('access')
    expect(auditLogMock).not.toHaveBeenCalled()
  })

  it('POST 400 body JSON inválido', async () => {
    const r = await POST(
      new Request('http://localhost/api/portal/admin/partner-access', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...adminHeaders },
        body: '{nope',
      }),
    )
    expect(r.status).toBe(400)
    expect(saveMock).not.toHaveBeenCalled()
  })

  it('POST 500 em erro inesperado do service', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    saveMock.mockRejectedValueOnce(new Error('Cloud SQL caiu'))
    const r = await POST(postReq({ config: {} }, adminHeaders))
    expect(r.status).toBe(500)
    consoleSpy.mockRestore()
  })
})
