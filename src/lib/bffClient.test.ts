import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// next/headers mock — server components only.
vi.mock('next/headers', () => ({
  headers: vi.fn(() =>
    Promise.resolve({
      get: (key: string) => {
        const map: Record<string, string> = {
          host: 'localhost:3000',
          'x-request-id': 'test-req-id',
        }
        return map[key.toLowerCase()] ?? null
      },
    }),
  ),
}))

import { bffJson, BffApiError } from './bffClient'

describe('bffJson (Phase 3 Wave 12)', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('faz GET para o loopback do processo (127.0.0.1), ignorando o header Host (anti-SSRF)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'x-request-id': 'test-req-id' }),
      json: () => Promise.resolve({ items: [] }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await bffJson<{ items: unknown[] }>('/api/portal/catalog')
    expect(result.items).toEqual([])
    // Destino fixo no loopback — NÃO derivado do `Host` (mockado como
    // 'localhost:3000'), que um cliente poderia forjar para 'attacker.tld'
    // levando o fetch interno (com o Cookie de sessão) a um host arbitrário.
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:3000/api/portal/catalog',
      expect.objectContaining({
        method: 'GET',
        cache: 'no-store',
      }),
    )
  })

  it('propaga x-request-id da request original para o BFF', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: () => Promise.resolve({}),
    })
    vi.stubGlobal('fetch', fetchMock)

    await bffJson('/api/portal/products')
    const sent = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>
    expect(sent['x-request-id']).toBe('test-req-id')
  })

  it('throws BffApiError em status 502 + extrai message do body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        headers: new Headers({ 'x-request-id': 'err-id' }),
        json: () => Promise.resolve({ message: 'Catalogo indisponivel.' }),
      }),
    )

    await expect(bffJson('/api/portal/catalog')).rejects.toMatchObject({
      name: 'BffApiError',
      status: 502,
      message: 'Catalogo indisponivel.',
      requestId: 'err-id',
    })
  })

  it('retorna null em 401 quando allowUnauthenticated=true', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers(),
        json: () => Promise.resolve({ message: 'auth required' }),
      }),
    )

    const r = await bffJson('/api/portal/catalog', { allowUnauthenticated: true })
    expect(r).toBeNull()
  })

  it('throws BffApiError em 401 quando allowUnauthenticated não setado', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers(),
        json: () => Promise.resolve({ message: 'Autenticacao obrigatoria.' }),
      }),
    )

    await expect(bffJson('/api/portal/catalog')).rejects.toMatchObject({
      status: 401,
    })
  })

  it('aceita baseUrl override (test only)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: () => Promise.resolve({}),
    })
    vi.stubGlobal('fetch', fetchMock)

    await bffJson('/api/portal/x', { baseUrl: 'https://override.example.com' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://override.example.com/api/portal/x')
  })

  it('BffApiError expõe status + requestId + details', () => {
    const e = new BffApiError('x', 502, 'rid', { error: 'foo' })
    expect(e.status).toBe(502)
    expect(e.requestId).toBe('rid')
    expect(e.details).toEqual({ error: 'foo' })
    expect(e.name).toBe('BffApiError')
  })

  // Wave 12.1 fix (review 2026-06-16): event listener cleanup defesa memory leak.
  it('remove event listener do signal externo após fetch (no leak)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: () => Promise.resolve({}),
      }),
    )
    const externalController = new AbortController()
    const addSpy = vi.spyOn(externalController.signal, 'addEventListener')
    const removeSpy = vi.spyOn(externalController.signal, 'removeEventListener')

    await bffJson('/api/portal/x', { signal: externalController.signal })

    // listener registrado uma vez + removido uma vez (mesma fn reference)
    expect(addSpy).toHaveBeenCalledTimes(1)
    expect(removeSpy).toHaveBeenCalledTimes(1)
    // Mesma function reference registrada e removida (não leak)
    expect(addSpy.mock.calls[0]?.[1]).toBe(removeSpy.mock.calls[0]?.[1])
  })

  it('cleanup ocorre mesmo quando fetch throws', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')))
    const externalController = new AbortController()
    const removeSpy = vi.spyOn(externalController.signal, 'removeEventListener')

    await expect(
      bffJson('/api/portal/x', { signal: externalController.signal }),
    ).rejects.toThrow()
    expect(removeSpy).toHaveBeenCalledTimes(1)
  })
})
