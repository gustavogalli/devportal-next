import { describe, expect, it } from 'vitest'
import {
  correlationHeaders,
  generateXsrfToken,
  jsonHeaders,
  jsonHeadersWithXsrf,
  XSRF_COOKIE_NAME,
  xsrfCookie,
} from './responseHeaders'

describe('jsonHeaders', () => {
  it('inclui Cache-Control: no-store + x-request-id', () => {
    const h = jsonHeaders('abc-123')
    expect(h['Cache-Control']).toBe('no-store')
    expect(h['x-request-id']).toBe('abc-123')
  })

  it('aceita requestId vazio (caller deve garantir UUID/header)', () => {
    const h = jsonHeaders('')
    expect(h['x-request-id']).toBe('')
  })
})

describe('correlationHeaders', () => {
  it('apenas x-request-id (sem Cache-Control)', () => {
    const h = correlationHeaders('xyz')
    expect(h['x-request-id']).toBe('xyz')
    expect(h['Cache-Control']).toBeUndefined()
  })
})

describe('XSRF double-submit', () => {
  it('generateXsrfToken — 64 hex chars, opaco e único', () => {
    const a = generateXsrfToken()
    const b = generateXsrfToken()
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).not.toBe(b)
  })

  it('xsrfCookie — Path=/, SameSite=Lax, sem HttpOnly', () => {
    const c = xsrfCookie('tok123', false)
    expect(c).toContain(`${XSRF_COOKIE_NAME}=tok123`)
    expect(c).toContain('Path=/')
    expect(c).toContain('SameSite=Lax')
    expect(c).not.toContain('HttpOnly')
    expect(c).not.toContain('Secure')
  })

  it('xsrfCookie — anexa Secure quando HTTPS', () => {
    expect(xsrfCookie('tok123', true)).toContain('Secure')
  })
})

describe('jsonHeadersWithXsrf (APPS-RESPONSE-XSRF-NOSTORE)', () => {
  it('junta no-store + x-request-id + Set-Cookie XSRF', () => {
    const req = new Request('http://localhost/api/portal/apps')
    const h = jsonHeadersWithXsrf('rid-1', req)
    expect(h['Cache-Control']).toBe('no-store')
    expect(h['x-request-id']).toBe('rid-1')
    expect(h['Set-Cookie']).toContain(`${XSRF_COOKIE_NAME}=`)
    expect(h['Set-Cookie']).not.toContain('Secure') // http → sem Secure
  })

  it('anexa Secure quando x-forwarded-proto=https (atrás do reverse proxy)', () => {
    const req = new Request('http://localhost/api/portal/apps', {
      headers: { 'x-forwarded-proto': 'https' },
    })
    expect(jsonHeadersWithXsrf('rid-2', req)['Set-Cookie']).toContain('Secure')
  })
})
