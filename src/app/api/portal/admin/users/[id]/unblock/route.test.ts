import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { unblockUserMock } = vi.hoisted(() => ({ unblockUserMock: vi.fn() }))

vi.mock('@/lib/auth/adminApprovalService', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/adminApprovalService')>(
    '@/lib/auth/adminApprovalService',
  )
  return { ...actual, unblockUser: unblockUserMock }
})
vi.mock('@/lib/usersStore', () => ({ usersStore: { __tag: 'usersStore' } }))

import { AdminApprovalError } from '@/lib/auth/adminApprovalService'
import { POST } from './route'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function req(headers: Record<string, string> = {}, body?: unknown): Request {
  return new Request('http://localhost/api/portal/admin/users/u-1/unblock', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const ctx = (id = 'u-1') => ({ params: Promise.resolve({ id }) })

function fullUser() {
  return {
    id: 'u-1',
    uid: 7,
    username: 'alice',
    email: 'alice@dasa.com.br',
    emailVerified: new Date('2026-01-01T00:00:00.000Z'),
    passwordHash: '$argon2id$SECRET',
    firstName: 'Alice',
    lastName: 'Silva',
    roles: ['authenticated'],
    status: 'active' as const,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  }
}

describe('POST /api/portal/admin/users/[id]/unblock', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    unblockUserMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const r = await POST(req(), ctx())
    expect(r.status).toBe(401)
    expect(unblockUserMock).not.toHaveBeenCalled()
  })

  it('403 não-admin', async () => {
    const r = await POST(req({ 'x-dev-user-id': 'u', 'x-dev-user-roles': 'authenticated' }), ctx())
    expect(r.status).toBe(403)
    expect(unblockUserMock).not.toHaveBeenCalled()
  })

  it('200 sucesso — user atualizado sem passwordHash', async () => {
    unblockUserMock.mockResolvedValueOnce({ user: fullUser() })
    const r = await POST(req({ ...adminHeaders, 'x-request-id': 'req-un-1' }), ctx())
    expect(r.status).toBe(200)
    expect(r.headers.get('x-request-id')).toBe('req-un-1')
    const body = await r.json()
    expect(body.user).toMatchObject({ id: 'u-1', status: 'active' })
    expect(body.user).not.toHaveProperty('passwordHash')
    expect(JSON.stringify(body)).not.toContain('SECRET')
  })

  it('repassa previousStatus do body + adminId + requestId ao service', async () => {
    unblockUserMock.mockResolvedValueOnce({ user: fullUser() })
    await POST(
      req({ ...adminHeaders, 'x-request-id': 'req-un-2' }, { previousStatus: 'pending' }),
      ctx('u-55'),
    )
    expect(unblockUserMock).toHaveBeenCalledWith(
      'u-55',
      expect.objectContaining({ adminId: 'admin', requestId: 'req-un-2', previousStatus: 'pending' }),
    )
  })

  it('funciona sem body (previousStatus opcional ausente)', async () => {
    unblockUserMock.mockResolvedValueOnce({ user: fullUser() })
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(200)
    const [, deps] = unblockUserMock.mock.calls[0]!
    expect(deps.previousStatus).toBeUndefined()
  })

  it('ignora previousStatus inválido do body (não passa "blocked" adiante)', async () => {
    unblockUserMock.mockResolvedValueOnce({ user: fullUser() })
    await POST(req(adminHeaders, { previousStatus: 'blocked' }), ctx())
    const [, deps] = unblockUserMock.mock.calls[0]!
    expect(deps.previousStatus).toBeUndefined()
  })

  it('404 NOT_FOUND', async () => {
    unblockUserMock.mockRejectedValueOnce(new AdminApprovalError('nope', 'NOT_FOUND'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(404)
  })

  it('409 INVALID_STATE', async () => {
    unblockUserMock.mockRejectedValueOnce(new AdminApprovalError('bad', 'INVALID_STATE'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(409)
  })

  it('500 em erro inesperado', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    unblockUserMock.mockRejectedValueOnce(new Error('boom'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(500)
    consoleSpy.mockRestore()
  })
})
