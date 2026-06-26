import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteJson, postJson, putJson, xsrfHeaders } from './portalMutation'

describe('xsrfHeaders', () => {
  afterEach(() => {
    // limpa o cookie entre testes
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
  })

  it('extrai o header do cookie XSRF-TOKEN', () => {
    document.cookie = 'XSRF-TOKEN=abc123; path=/'
    expect(xsrfHeaders()).toEqual({ 'X-XSRF-TOKEN': 'abc123' })
  })

  it('vazio quando não há cookie', () => {
    expect(xsrfHeaders()).toEqual({})
  })
})

describe('postJson / deleteJson', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=tok; path=/'
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
  })

  it('POST envia body JSON + header XSRF + same-origin e devolve {ok,status,data}', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: '9' }) })
    const result = await postJson('/api/portal/apps/x/credentials', { foo: 1 })
    expect(result).toEqual({ ok: true, status: 201, data: { id: '9' } })
    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/apps/x/credentials')
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('same-origin')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.headers['X-XSRF-TOKEN']).toBe('tok')
    expect(JSON.parse(init.body)).toEqual({ foo: 1 })
  })

  it('propaga ok=false em status de erro com corpo', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 409, json: async () => ({ message: 'conflito' }) })
    const result = await postJson('/x')
    expect(result.ok).toBe(false)
    expect(result.status).toBe(409)
    expect((result.data as { message: string }).message).toBe('conflito')
  })

  it('corpo não-JSON vira {}', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('not json')
      },
    })
    const result = await postJson('/x')
    expect(result.data).toEqual({})
  })

  it('DELETE não envia body', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ deleted: true }) })
    await deleteJson('/api/portal/apps/x')
    const [, init] = fetchMock.mock.calls[0]!
    expect(init.method).toBe('DELETE')
    expect(init.body).toBeUndefined()
  })

  it('PUT envia body JSON + header XSRF + same-origin', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: '9' }) })
    const result = await putJson('/api/portal/apps/x', { name: 'Novo' })
    expect(result).toEqual({ ok: true, status: 200, data: { id: '9' } })
    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/apps/x')
    expect(init.method).toBe('PUT')
    expect(init.credentials).toBe('same-origin')
    expect(init.headers['X-XSRF-TOKEN']).toBe('tok')
    expect(JSON.parse(init.body)).toEqual({ name: 'Novo' })
  })
})
