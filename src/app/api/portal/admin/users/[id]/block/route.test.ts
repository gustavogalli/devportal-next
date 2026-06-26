import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { blockUserMock } = vi.hoisted(() => ({ blockUserMock: vi.fn() }))

vi.mock('@/lib/auth/adminApprovalService', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/adminApprovalService')>(
    '@/lib/auth/adminApprovalService',
  )
  return { ...actual, blockUser: blockUserMock }
})
vi.mock('@/lib/usersStore', () => ({ usersStore: { __tag: 'usersStore' } }))

import { AdminApprovalError } from '@/lib/auth/adminApprovalService'
import { POST } from './route'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function req(headers: Record<string, string> = {}, body?: unknown): Request {
  return new Request('http://localhost/api/portal/admin/users/u-1/block', {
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
    status: 'blocked' as const,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  }
}

describe('POST /api/portal/admin/users/[id]/block', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    blockUserMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const r = await POST(req(), ctx())
    expect(r.status).toBe(401)
    expect(blockUserMock).not.toHaveBeenCalled()
  })

  it('403 não-admin', async () => {
    const r = await POST(req({ 'x-dev-user-id': 'u', 'x-dev-user-roles': 'authenticated' }), ctx())
    expect(r.status).toBe(403)
    expect(blockUserMock).not.toHaveBeenCalled()
  })

  it('200 sucesso — user atualizado sem passwordHash', async () => {
    blockUserMock.mockResolvedValueOnce({ user: fullUser() })
    const r = await POST(req({ ...adminHeaders, 'x-request-id': 'req-bl-1' }), ctx())
    expect(r.status).toBe(200)
    expect(r.headers.get('x-request-id')).toBe('req-bl-1')
    const body = await r.json()
    expect(body.user).toMatchObject({ id: 'u-1', status: 'blocked' })
    expect(body.user).not.toHaveProperty('passwordHash')
    expect(JSON.stringify(body)).not.toContain('SECRET')
  })

  it('repassa o reason do body + adminId + requestId ao service', async () => {
    blockUserMock.mockResolvedValueOnce({ user: fullUser() })
    await POST(req({ ...adminHeaders, 'x-request-id': 'req-bl-2' }, { reason: 'spam' }), ctx('u-77'))
    expect(blockUserMock).toHaveBeenCalledWith(
      'u-77',
      expect.objectContaining({ adminId: 'admin', requestId: 'req-bl-2', reason: 'spam' }),
    )
  })

  it('funciona sem body (reason opcional ausente)', async () => {
    blockUserMock.mockResolvedValueOnce({ user: fullUser() })
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(200)
    const [, deps] = blockUserMock.mock.calls[0]!
    expect(deps.reason).toBeUndefined()
  })

  it('404 NOT_FOUND', async () => {
    blockUserMock.mockRejectedValueOnce(new AdminApprovalError('nope', 'NOT_FOUND'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(404)
  })

  it('409 INVALID_STATE', async () => {
    blockUserMock.mockRejectedValueOnce(new AdminApprovalError('bad', 'INVALID_STATE'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(409)
  })

  it('500 em erro inesperado', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    blockUserMock.mockRejectedValueOnce(new Error('boom'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(500)
    consoleSpy.mockRestore()
  })
})
