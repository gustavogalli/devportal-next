import { describe, expect, it } from 'vitest'
import {
  authHeaders,
  authJsonResponse,
  errorResponse,
  filterFieldErrors,
  isSecureRequest,
} from './portalResponse'

// Contrato de resposta JSON dos endpoints de auth do portal — corpo
// padronizado { message, errors }, cache não-armazenável, correlação
// x-request-id e cookie XSRF double-submit.

describe('filterFieldErrors', () => {
  it('descarta campos com string vazia e preserva os preenchidos', () => {
    expect(
      filterFieldErrors({ identifier: 'Informe o usuario.', password: '' }),
    ).toEqual({ identifier: 'Informe o usuario.' })
  })

  it('junta arrays não-vazios e descarta arrays só com vazios', () => {
    expect(
      filterFieldErrors({
        email: ['Informe o email.', 'Email invalido.'],
        password: ['', ''],
      }),
    ).toEqual({ email: 'Informe o email.; Email invalido.' })
  })

  it('retorna objeto vazio quando não há erros reais', () => {
    expect(filterFieldErrors({ a: '', b: [] })).toEqual({})
  })
})

describe('isSecureRequest', () => {
  it('usa x-forwarded-proto quando presente (reverse proxy termina TLS)', () => {
    const req = new Request('http://internal/x', {
      headers: { 'x-forwarded-proto': 'https' },
    })
    expect(isSecureRequest(req)).toBe(true)
  })

  it('pega o primeiro valor de x-forwarded-proto com múltiplos saltos', () => {
    const req = new Request('http://internal/x', {
      headers: { 'x-forwarded-proto': 'https, http' },
    })
    expect(isSecureRequest(req)).toBe(true)
  })

  it('cai para o protocolo da URL quando não há header', () => {
    expect(isSecureRequest(new Request('https://portal/x'))).toBe(true)
    expect(isSecureRequest(new Request('http://portal/x'))).toBe(false)
  })
})

describe('authHeaders', () => {
  it('marca cache não-armazenável e ecoa o x-request-id', () => {
    expect(authHeaders('rid-1')).toEqual({
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'x-request-id': 'rid-1',
    })
  })
})

describe('authJsonResponse', () => {
  it('serializa o payload, aplica status e headers de cache/correlação', async () => {
    const res = authJsonResponse(
      { authenticated: false, user: null },
      { status: 200, requestId: 'rid-2', secure: false },
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate')
    expect(res.headers.get('x-request-id')).toBe('rid-2')
    await expect(res.json()).resolves.toEqual({ authenticated: false, user: null })
  })

  it('anexa um cookie XSRF-TOKEN com Secure em requisição HTTPS', () => {
    const res = authJsonResponse({ ok: true }, { requestId: 'rid-3', secure: true })
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/^XSRF-TOKEN=[0-9a-f]{64}/)
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Secure')
    expect(cookie).not.toContain('HttpOnly')
  })

  it('não marca Secure em requisição HTTP', () => {
    const res = authJsonResponse({ ok: true }, { requestId: 'rid-4', secure: false })
    expect(res.headers.get('set-cookie') ?? '').not.toContain('Secure')
  })

  it('deriva secure do Request quando secure não é passado', () => {
    const req = new Request('http://internal/x', {
      headers: { 'x-forwarded-proto': 'https' },
    })
    const res = authJsonResponse({ ok: true }, { requestId: 'rid-5', request: req })
    expect(res.headers.get('set-cookie') ?? '').toContain('Secure')
  })

  it('status default é 200', () => {
    const res = authJsonResponse({ ok: true }, { requestId: 'rid-6', secure: false })
    expect(res.status).toBe(200)
  })
})

describe('errorResponse', () => {
  it('monta corpo { message, errors } com erros filtrados e o status dado', async () => {
    const res = errorResponse(
      'Preencha email ou usuario e senha.',
      { identifier: 'Informe email ou usuario.', password: '' },
      422,
      { requestId: 'rid-7', secure: false },
    )
    expect(res.status).toBe(422)
    await expect(res.json()).resolves.toEqual({
      message: 'Preencha email ou usuario e senha.',
      errors: { identifier: 'Informe email ou usuario.' },
    })
  })

  it('também anexa o cookie XSRF e os headers de cache', () => {
    const res = errorResponse('erro', {}, 400, { requestId: 'rid-8', secure: true })
    expect(res.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate')
    expect(res.headers.get('x-request-id')).toBe('rid-8')
    expect(res.headers.get('set-cookie') ?? '').toContain('XSRF-TOKEN=')
  })

  it('errors vazio vira objeto vazio (não undefined)', async () => {
    const res = errorResponse('erro', {}, 403, { requestId: 'rid-9', secure: false })
    await expect(res.json()).resolves.toEqual({ message: 'erro', errors: {} })
  })
})
