import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { approveUserMock, getMailerMock, getEnvMock } = vi.hoisted(() => ({
  approveUserMock: vi.fn(),
  getMailerMock: vi.fn(() => ({ send: vi.fn() })),
  getEnvMock: vi.fn(() => ({ NEXTAUTH_URL: 'https://portal.dasa.com.br' })),
}))

vi.mock('@/lib/auth/adminApprovalService', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/adminApprovalService')>(
    '@/lib/auth/adminApprovalService',
  )
  return { ...actual, approveUser: approveUserMock }
})
vi.mock('@/lib/usersStore', () => ({ usersStore: { __tag: 'usersStore' } }))
vi.mock('@/lib/mailer', () => ({ getMailer: getMailerMock }))
vi.mock('@/lib/env', () => ({ getEnv: getEnvMock }))

import { AdminApprovalError } from '@/lib/auth/adminApprovalService'
import { POST } from './route'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function req(headers: Record<string, string> = {}, body?: unknown): Request {
  return new Request('http://localhost/api/portal/admin/users/u-1/approve', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const ctx = (id = 'u-1') => ({ params: Promise.resolve({ id }) })

// User completo do store — inclui passwordHash, que NUNCA pode vazar na resposta.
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

describe('POST /api/portal/admin/users/[id]/approve', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    approveUserMock.mockReset()
    getMailerMock.mockClear()
    getEnvMock.mockClear()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const r = await POST(req(), ctx())
    expect(r.status).toBe(401)
    expect(approveUserMock).not.toHaveBeenCalled()
  })

  it('403 autenticado mas não-admin', async () => {
    const r = await POST(req({ 'x-dev-user-id': 'u', 'x-dev-user-roles': 'authenticated' }), ctx())
    expect(r.status).toBe(403)
    expect(approveUserMock).not.toHaveBeenCalled()
  })

  it('200 sucesso — devolve o user atualizado sem passwordHash + ecoa requestId', async () => {
    approveUserMock.mockResolvedValueOnce({ user: fullUser(), mailQueued: true })
    const r = await POST(req({ ...adminHeaders, 'x-request-id': 'req-ap-1' }), ctx())
    expect(r.status).toBe(200)
    expect(r.headers.get('x-request-id')).toBe('req-ap-1')
    const body = await r.json()
    expect(body.user).toMatchObject({ id: 'u-1', status: 'active', email: 'alice@dasa.com.br' })
    expect(body.user).not.toHaveProperty('passwordHash')
    expect(JSON.stringify(body)).not.toContain('argon2id')
    expect(JSON.stringify(body)).not.toContain('SECRET')
  })

  it('passa o id da rota, o adminId logado e o requestId ao service', async () => {
    approveUserMock.mockResolvedValueOnce({ user: fullUser(), mailQueued: true })
    await POST(req({ ...adminHeaders, 'x-request-id': 'req-ap-2' }), ctx('u-99'))
    expect(approveUserMock).toHaveBeenCalledWith(
      'u-99',
      expect.objectContaining({
        adminId: 'admin',
        requestId: 'req-ap-2',
        baseUrl: 'https://portal.dasa.com.br',
        userStore: { __tag: 'usersStore' },
      }),
    )
  })

  it('404 quando o service lança NOT_FOUND', async () => {
    approveUserMock.mockRejectedValueOnce(new AdminApprovalError('nope', 'NOT_FOUND'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(404)
  })

  it('409 quando o service lança INVALID_STATE', async () => {
    approveUserMock.mockRejectedValueOnce(new AdminApprovalError('bad', 'INVALID_STATE'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(409)
  })

  it('422 quando o service lança EMAIL_NOT_VERIFIED', async () => {
    approveUserMock.mockRejectedValueOnce(new AdminApprovalError('unverified', 'EMAIL_NOT_VERIFIED'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(422)
  })

  it('500 em erro inesperado', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    approveUserMock.mockRejectedValueOnce(new Error('boom'))
    const r = await POST(req(adminHeaders), ctx())
    expect(r.status).toBe(500)
    consoleSpy.mockRestore()
  })
})
