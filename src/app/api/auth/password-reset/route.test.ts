import { beforeEach, describe, expect, it, vi } from 'vitest'

// Phase 3 — password-reset por identifier (email OU username).
// Cobre: 422 identifier vazio, enumeration defense (mesma resposta p/ um dado
// identifier), resolução por username, gate de conta ativa, 413, x-request-id,
// cookie XSRF, mailer fail-soft.

const {
  findByEmailMock,
  findByUsernameMock,
  issueTokenMock,
  mailerSendMock,
  isAllowedMock,
  registerFloodMock,
} = vi.hoisted(() => ({
  findByEmailMock: vi.fn(),
  findByUsernameMock: vi.fn(),
  issueTokenMock: vi.fn(),
  mailerSendMock: vi.fn(),
  isAllowedMock: vi.fn(),
  registerFloodMock: vi.fn(),
}))

vi.mock('@/lib/usersStore', () => ({
  usersStore: { findByEmail: findByEmailMock, findByUsername: findByUsernameMock },
}))

vi.mock('@/lib/rateLimit', () => ({
  rateLimiter: { isAllowed: isAllowedMock, register: registerFloodMock, clear: vi.fn() },
}))

vi.mock('@/lib/tokens', () => ({
  getTokenStore: () => ({}),
  issueToken: issueTokenMock,
}))

vi.mock('@/lib/mailer', () => ({
  getMailer: () => ({ send: mailerSendMock }),
}))

vi.mock('@/lib/env', () => ({
  getEnv: () => ({ NEXTAUTH_URL: 'http://localhost:3000', NODE_ENV: 'test' }),
  __resetEnvForTests: () => {},
}))

import { POST } from './route'

function makeReq(body: unknown, headers: Record<string, string> = {}): Request {
  const s = JSON.stringify(body)
  return new Request('http://localhost/api/auth/password-reset', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(s)),
      ...headers,
    },
    body: s,
  })
}

const ACTIVE_USER = {
  id: 'uid-1',
  email: 'alice@dasa.com.br',
  firstName: 'Alice',
  status: 'active' as const,
}

function mockIssuedToken(raw: string) {
  issueTokenMock.mockResolvedValueOnce({ rawToken: raw, tokenId: 'tid', expiresAt: new Date() })
  mailerSendMock.mockResolvedValueOnce({ accepted: [ACTIVE_USER.email] })
}

describe('POST /api/auth/password-reset', () => {
  beforeEach(() => {
    findByEmailMock.mockReset()
    findByUsernameMock.mockReset()
    findByUsernameMock.mockResolvedValue(null)
    issueTokenMock.mockReset()
    mailerSendMock.mockReset()
    isAllowedMock.mockReset()
    isAllowedMock.mockReturnValue(true)
    registerFloodMock.mockReset()
  })

  it('422 quando identifier vazio, com error shape {message, errors}', async () => {
    const res = await POST(makeReq({ identifier: '   ' }))
    expect(res.status).toBe(422)
    await expect(res.json()).resolves.toEqual({
      message: expect.stringContaining('email ou usuario'),
      errors: { identifier: expect.any(String) },
    })
    expect(findByEmailMock).not.toHaveBeenCalled()
  })

  it('200 quando identifier NÃO cadastrado (enumeration defense)', async () => {
    findByEmailMock.mockResolvedValueOnce(null)
    const res = await POST(makeReq({ identifier: 'desconhecido@dasa.com.br' }))
    expect(res.status).toBe(200)
    expect(issueTokenMock).not.toHaveBeenCalled()
  })

  it('200 + token + email quando identifier (email) ativo', async () => {
    findByEmailMock.mockResolvedValueOnce(ACTIVE_USER)
    mockIssuedToken('tok-raw')

    const res = await POST(makeReq({ identifier: 'alice@dasa.com.br' }))
    expect(res.status).toBe(200)
    expect(issueTokenMock).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'password_reset', userId: 'uid-1' }),
      expect.anything(),
    )
    expect(mailerSendMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'alice@dasa.com.br' }),
    )
  })

  it('resolve por username quando identifier não é email', async () => {
    findByEmailMock.mockResolvedValueOnce(null)
    findByUsernameMock.mockResolvedValueOnce(ACTIVE_USER)
    mockIssuedToken('tok-user')

    const res = await POST(makeReq({ identifier: 'alice.silva' }))
    expect(res.status).toBe(200)
    expect(findByUsernameMock).toHaveBeenCalledWith('alice.silva')
    expect(issueTokenMock).toHaveBeenCalled()
  })

  it('compat: aceita {email} como alias de identifier', async () => {
    findByEmailMock.mockResolvedValueOnce(ACTIVE_USER)
    mockIssuedToken('tok-alias')
    const res = await POST(makeReq({ email: 'alice@dasa.com.br' }))
    expect(res.status).toBe(200)
    expect(issueTokenMock).toHaveBeenCalled()
  })

  it('conta NÃO ativa (blocked/pending) → 200 mas sem token/email', async () => {
    findByEmailMock.mockResolvedValueOnce({ ...ACTIVE_USER, status: 'blocked' })
    const res = await POST(makeReq({ identifier: 'alice@dasa.com.br' }))
    expect(res.status).toBe(200)
    expect(issueTokenMock).not.toHaveBeenCalled()
    expect(mailerSendMock).not.toHaveBeenCalled()
  })

  it('200 mesmo quando mailer falha (fail-soft)', async () => {
    findByEmailMock.mockResolvedValueOnce(ACTIVE_USER)
    issueTokenMock.mockResolvedValueOnce({ rawToken: 'r', tokenId: 't', expiresAt: new Date() })
    mailerSendMock.mockRejectedValueOnce(new Error('SMTP down'))
    const res = await POST(makeReq({ identifier: 'alice@dasa.com.br' }))
    expect(res.status).toBe(200)
  })

  it('413 quando body maior que o limite', async () => {
    const big = 'x'.repeat(11 * 1024)
    const req = new Request('http://localhost/api/auth/password-reset', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': String(big.length) },
      body: big,
    })
    const res = await POST(req)
    expect(res.status).toBe(413)
    expect(findByEmailMock).not.toHaveBeenCalled()
  })

  it('propaga x-request-id e emite cookie XSRF', async () => {
    findByEmailMock.mockResolvedValueOnce(null)
    const res = await POST(makeReq({ identifier: 'x@dasa.com.br' }, { 'x-request-id': 'req-pr-1' }))
    expect(res.headers.get('x-request-id')).toBe('req-pr-1')
    expect(res.headers.get('set-cookie') ?? '').toContain('XSRF-TOKEN=')
    expect(res.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate')
  })

  it('429 quando o flood por IP é excedido', async () => {
    isAllowedMock.mockImplementation((event: string) => event !== 'password_request_ip')
    const res = await POST(makeReq({ identifier: 'alice@dasa.com.br' }, { 'x-forwarded-for': '1.2.3.4' }))
    expect(res.status).toBe(429)
    await expect(res.json()).resolves.toEqual({
      message: expect.stringContaining('IP'),
      errors: {},
    })
    // Não chega a resolver a conta nem emitir token.
    expect(findByEmailMock).not.toHaveBeenCalled()
    expect(issueTokenMock).not.toHaveBeenCalled()
  })

  it('flood por conta excedido → 200 silencioso (sem token, sem vazar existência)', async () => {
    // IP permitido, conta (password_request_user) bloqueada.
    isAllowedMock.mockImplementation((event: string) => event !== 'password_request_user')
    findByEmailMock.mockResolvedValueOnce(ACTIVE_USER)
    const res = await POST(makeReq({ identifier: 'alice@dasa.com.br' }, { 'x-forwarded-for': '1.2.3.4' }))
    expect(res.status).toBe(200)
    expect(issueTokenMock).not.toHaveBeenCalled()
    expect(mailerSendMock).not.toHaveBeenCalled()
  })

  it('registra o flood por IP em toda solicitação não-vazia', async () => {
    findByEmailMock.mockResolvedValueOnce(null)
    await POST(makeReq({ identifier: 'x@dasa.com.br' }, { 'x-forwarded-for': '9.9.9.9' }))
    expect(registerFloodMock).toHaveBeenCalledWith(
      'password_request_ip',
      expect.any(Number),
      '9.9.9.9',
    )
  })

  it('mensagem IDÊNTICA para um mesmo identifier exista ou não a conta', async () => {
    // Mesmo identifier, conta inexistente.
    findByEmailMock.mockResolvedValueOnce(null)
    const res1 = await POST(makeReq({ identifier: 'probe@dasa.com.br' }))
    const { message: msg1 } = await res1.json()

    // Mesmo identifier, conta existente e ativa.
    findByEmailMock.mockResolvedValueOnce(ACTIVE_USER)
    mockIssuedToken('tok-enum')
    const res2 = await POST(makeReq({ identifier: 'probe@dasa.com.br' }))
    const { message: msg2 } = await res2.json()

    expect(msg1).toBe(msg2)
  })
})
