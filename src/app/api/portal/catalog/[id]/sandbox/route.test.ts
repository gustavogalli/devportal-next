import { afterEach, describe, expect, it, vi } from 'vitest'

// Cobre o wiring do cookie XSRF (SBX-XSRF-COOKIE) na rota do sandbox.
// runSandbox/auth/bodySize são mockados — o foco é o contrato HTTP da rota.

const { getCurrentUserMock, runSandboxMock, checkBodySizeMock } = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
  runSandboxMock: vi.fn(),
  checkBodySizeMock: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ getCurrentUser: getCurrentUserMock }))
vi.mock('@/lib/sandbox/sandboxService', () => ({ runSandbox: runSandboxMock }))
vi.mock('@/lib/httpGuards', () => ({ checkBodySize: checkBodySizeMock }))

import { POST } from './route'

function makeRequest(body: unknown): Request {
  return new Request('https://portal.dasa.com.br/api/portal/catalog/47/sandbox', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-request-id': 'req-xsrf' },
    body: JSON.stringify(body),
  })
}

const context = { params: Promise.resolve({ id: '47' }) }

describe('POST /api/portal/catalog/[id]/sandbox — cookie XSRF', () => {
  afterEach(() => {
    getCurrentUserMock.mockReset()
    runSandboxMock.mockReset()
    checkBodySizeMock.mockReset()
  })

  it('anexa Set-Cookie XSRF-TOKEN (Secure em HTTPS) na resposta 200', async () => {
    getCurrentUserMock.mockResolvedValueOnce({ id: 'do_silva' })
    checkBodySizeMock.mockReturnValueOnce(null)
    runSandboxMock.mockResolvedValueOnce({
      status: 200,
      statusText: 'OK',
      url: 'https://api-gateway-01-hml.dasa.com.br/ping',
      latencyMs: 12,
      headers: {},
      body: 'pong',
      truncated: false,
    })

    const res = await POST(makeRequest({ method: 'GET', serverUrl: 'x', path: '/ping' }), context)

    expect(res.status).toBe(200)
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/XSRF-TOKEN=[0-9a-f]{64}/)
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Secure')
    expect(cookie).not.toContain('HttpOnly')
    expect(res.headers.get('x-request-id')).toBe('req-xsrf')
  })

  it('não anexa cookie quando a sandbox falha (resposta de erro)', async () => {
    getCurrentUserMock.mockResolvedValueOnce({ id: 'do_silva' })
    checkBodySizeMock.mockReturnValueOnce(null)
    const { AppsServiceError } = await import('@/lib/appsService')
    runSandboxMock.mockRejectedValueOnce(new AppsServiceError('destino bloqueado', 422))

    const res = await POST(makeRequest({ method: 'GET', serverUrl: 'x', path: '/ping' }), context)

    expect(res.status).toBe(422)
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})
