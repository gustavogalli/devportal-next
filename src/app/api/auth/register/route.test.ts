import { beforeEach, describe, expect, it, vi } from 'vitest'

// TDD Phase 5 — register route.
// Strategy: mock registerNewUser (service) para isolar a rota dos deps reais.
// Os testes verificam: validação Zod (email/password/confirmPassword), 409,
// 413 body-size, 201 happy path, 503 Phase-6.1, x-request-id propagation.

const { registerNewUserMock } = vi.hoisted(() => ({
  registerNewUserMock: vi.fn(),
}))

vi.mock('@/lib/auth/registerService', () => ({
  registerNewUser: registerNewUserMock,
}))

vi.mock('@/lib/usersStore', () => ({ usersStore: {} }))
vi.mock('@/lib/tokens', () => ({ getTokenStore: () => ({}) }))
vi.mock('@/lib/mailer', () => ({ getMailer: () => ({}) }))
vi.mock('@/lib/env', () => ({
  getEnv: () => ({ NEXTAUTH_URL: 'http://localhost:3000', NODE_ENV: 'test' }),
  __resetEnvForTests: () => {},
}))

import { POST } from './route'

function makeReq(body: unknown, headers: Record<string, string> = {}): Request {
  const s = JSON.stringify(body)
  return new Request('http://localhost/api/auth/register', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(s)),
      ...headers,
    },
    body: s,
  })
}

const VALID = {
  email: 'alice@dasa.com.br',
  firstName: 'Alice',
  lastName: 'Silva',
  password: 'SuperSegura123!',
  confirmPassword: 'SuperSegura123!',
}

describe('POST /api/auth/register', () => {
  beforeEach(() => registerNewUserMock.mockReset())

  it('retorna 201 + userId/email/mailQueued no body', async () => {
    registerNewUserMock.mockResolvedValueOnce({
      user: { id: 'uid-1', email: 'alice@dasa.com.br', status: 'pending' },
      mailQueued: true,
      tokenIdForAudit: 'tok-1',
    })
    const res = await POST(makeReq(VALID))
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json).toMatchObject({ userId: 'uid-1', email: 'alice@dasa.com.br', mailQueued: true })
  })

  it('propaga x-request-id no header da resposta', async () => {
    registerNewUserMock.mockResolvedValueOnce({
      user: { id: 'uid-2', email: 'alice@dasa.com.br', status: 'pending' },
      mailQueued: false,
      tokenIdForAudit: 'tok-2',
    })
    const res = await POST(makeReq(VALID, { 'x-request-id': 'req-reg-1' }))
    expect(res.headers.get('x-request-id')).toBe('req-reg-1')
  })

  it('retorna 400 quando password !== confirmPassword', async () => {
    const res = await POST(makeReq({ ...VALID, confirmPassword: 'outra123456!' }))
    expect(res.status).toBe(400)
    expect(registerNewUserMock).not.toHaveBeenCalled()
  })

  it('retorna 400 quando email inválido', async () => {
    const res = await POST(makeReq({ ...VALID, email: 'nao-eh-email' }))
    expect(res.status).toBe(400)
    expect(registerNewUserMock).not.toHaveBeenCalled()
  })

  it('retorna 400 quando password curta (< 12 chars)', async () => {
    const res = await POST(
      makeReq({ ...VALID, password: 'curta', confirmPassword: 'curta' }),
    )
    expect(res.status).toBe(400)
    expect(registerNewUserMock).not.toHaveBeenCalled()
  })

  it('retorna 400 quando campo extra inesperado (strict schema)', async () => {
    const res = await POST(makeReq({ ...VALID, campo_nao_esperado: 'hack' }))
    expect(res.status).toBe(400)
    expect(registerNewUserMock).not.toHaveBeenCalled()
  })

  it('retorna 409 quando email já cadastrado (UserServiceError EMAIL_TAKEN)', async () => {
    const { UserServiceError } = await import('@/lib/userService')
    registerNewUserMock.mockRejectedValueOnce(
      new UserServiceError('Email já cadastrado.', 'EMAIL_TAKEN', 409),
    )
    const res = await POST(makeReq(VALID))
    expect(res.status).toBe(409)
    const json = await res.json()
    expect(json.message).toBeTruthy()
  })

  it('retorna 413 quando body maior que 10 KiB (Content-Length)', async () => {
    const big = 'x'.repeat(11 * 1024)
    const req = new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': String(big.length) },
      body: big,
    })
    const res = await POST(req)
    expect(res.status).toBe(413)
    expect(registerNewUserMock).not.toHaveBeenCalled()
  })

  it('retorna 500 em erro interno inesperado do registro', async () => {
    registerNewUserMock.mockRejectedValueOnce(
      new Error('ECONNREFUSED: Cloud SQL indisponível'),
    )
    const res = await POST(makeReq(VALID))
    expect(res.status).toBe(500)
  })

  it('retorna 400 quando body não é JSON válido', async () => {
    const req = new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'nao-eh-json',
    })
    const res = await POST(req)
    expect(res.status).toBe(400)
    expect(registerNewUserMock).not.toHaveBeenCalled()
  })
})
