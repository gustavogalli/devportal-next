import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { signOutMock } = vi.hoisted(() => ({ signOutMock: vi.fn() }))

vi.mock('@/auth', () => ({ signOut: signOutMock }))

import { POST } from './route'

function postReq(headers: Record<string, string> = {}): Request {
  return new Request('http://internal/api/react-auth/logout', {
    method: 'POST',
    headers: { host: 'internal', ...headers },
  })
}

function sameOriginReq(extra: Record<string, string> = {}): Request {
  return postReq({ origin: 'http://internal', ...extra })
}

describe('POST /api/react-auth/logout', () => {
  beforeEach(() => {
    signOutMock.mockReset()
    signOutMock.mockResolvedValue(undefined)
  })
  afterEach(() => signOutMock.mockReset())

  it('bloqueia 403 quando falta Origin/Referer (CSRF)', async () => {
    const res = await POST(postReq({ 'x-request-id': 'rid-1' }))
    expect(res.status).toBe(403)
    await expect(res.json()).resolves.toEqual({
      message: expect.stringContaining('CSRF'),
      errors: {},
    })
    expect(signOutMock).not.toHaveBeenCalled()
  })

  it('bloqueia 403 quando Sec-Fetch-Site=cross-site', async () => {
    const res = await POST(sameOriginReq({ 'sec-fetch-site': 'cross-site' }))
    expect(res.status).toBe(403)
    expect(signOutMock).not.toHaveBeenCalled()
  })

  it('same-origin → 200 {authenticated:false,user:null} + signOut + cookies de sessão expirados', async () => {
    const res = await POST(sameOriginReq({ 'x-request-id': 'rid-2' }))
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ authenticated: false, user: null })
    expect(signOutMock).toHaveBeenCalledWith({ redirect: false })
    expect(res.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate')
    expect(res.headers.get('x-request-id')).toBe('rid-2')

    const cookies = res.headers.getSetCookie()
    // XSRF reemitido + sessão NextAuth expirada (Max-Age=0).
    expect(cookies.some((c) => c.startsWith('XSRF-TOKEN='))).toBe(true)
    const cleared = cookies.filter((c) => c.includes('authjs.session-token='))
    expect(cleared.length).toBeGreaterThanOrEqual(1)
    expect(cleared.every((c) => /Max-Age=0/i.test(c))).toBe(true)
  })

  it('fail-soft: signOut lança mas ainda responde 200 e expira a sessão', async () => {
    signOutMock.mockRejectedValueOnce(new Error('no session'))
    const res = await POST(sameOriginReq())
    expect(res.status).toBe(200)
    const cookies = res.headers.getSetCookie()
    expect(cookies.some((c) => c.includes('authjs.session-token='))).toBe(true)
  })

  it('marca Secure no cookie de sessão __Secure- em HTTPS', async () => {
    // Request HTTPS coerente: atrás do Nginx o Origin do browser é https e o
    // x-forwarded-proto também — o same-origin compara host+porta 443 (o proto
    // vem do x-forwarded-proto, não do request.url http do hop interno).
    const res = await POST(
      sameOriginReq({ 'x-forwarded-proto': 'https', origin: 'https://internal' }),
    )
    const cookies = res.headers.getSetCookie()
    const secureClear = cookies.find((c) => c.startsWith('__Secure-authjs.session-token='))
    expect(secureClear).toBeDefined()
    expect(secureClear).toMatch(/Secure/i)
  })
})
