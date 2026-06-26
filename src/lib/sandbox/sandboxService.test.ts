import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from '../auth'

// Regressão Cat. 4 (typecheck 2026-06-19): runSandbox carregava o spec via
// `loadApidocSpec` → `drupalJsonApiGet` (shim morto que lança). O loader local
// `loadOpenApiSpecForCatalogItem` (openapiRegistry) lê do store/arquivo local.
// Estes testes travam a religação — não existia teste de sandbox antes.

const { getCatalogItemByIdMock, loadSpecMock } = vi.hoisted(() => ({
  getCatalogItemByIdMock: vi.fn(),
  loadSpecMock: vi.fn(),
}))

vi.mock('../catalogService', () => ({
  getCatalogItemById: getCatalogItemByIdMock,
}))

vi.mock('../openapiRegistry', () => ({
  loadOpenApiSpecForCatalogItem: loadSpecMock,
}))

import { runSandbox } from './sandboxService'

const mutableEnv = process.env as Record<string, string | undefined>
const user = { id: 'do_silva' } as unknown as CurrentUser
const item = { id: '47', slug: 'vinc-fhir-delivery', title: 'VINC FHIR Delivery' }
const baseReq = {
  method: 'GET',
  serverUrl: 'https://api-gateway-01-hml.dasa.com.br',
  path: '/ping',
}

describe('runSandbox — spec via registry local (Cat. 4 rewire)', () => {
  const orig = process.env.NODE_ENV

  beforeEach(() => {
    getCatalogItemByIdMock.mockReset()
    loadSpecMock.mockReset()
    mutableEnv.NODE_ENV = 'test'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = orig
  })

  it('chama loadOpenApiSpecForCatalogItem com {id, slug, title} e 422 quando sem spec', async () => {
    getCatalogItemByIdMock.mockResolvedValueOnce(item)
    loadSpecMock.mockResolvedValueOnce(null)

    await expect(runSandbox(user, '47', baseReq)).rejects.toMatchObject({ statusCode: 422 })
    expect(loadSpecMock).toHaveBeenCalledWith({
      id: '47',
      slug: 'vinc-fhir-delivery',
      title: 'VINC FHIR Delivery',
    })
  })

  it('executa a chamada quando a spec local declara server + operação', async () => {
    getCatalogItemByIdMock.mockResolvedValueOnce(item)
    loadSpecMock.mockResolvedValueOnce({
      servers: [{ url: 'https://api-gateway-01-hml.dasa.com.br' }],
      paths: { '/ping': { get: { responses: {} } } },
    })

    const fetchImpl = vi.fn(async () => ({
      status: 200,
      statusText: 'OK',
      headers: { forEach: () => {} },
      text: async () => 'pong',
    })) as unknown as typeof fetch

    const res = await runSandbox(user, '47', baseReq, {
      fetchImpl,
      dnsLookup: async () => ['34.160.12.34'],
    })

    expect(res.status).toBe(200)
    expect(res.body).toBe('pong')
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api-gateway-01-hml.dasa.com.br/ping',
      expect.objectContaining({ method: 'GET' }),
    )
  })
})

// ---- Fase 2 restante: response shape, headers, JSON pretty, sanitize, 502 ----

function makeHeaders(map: Record<string, string>): { forEach: (cb: (v: string, k: string) => void) => void } {
  return {
    forEach(cb) {
      for (const [k, v] of Object.entries(map)) cb(v, k)
    },
  }
}

const richSpec = {
  servers: [{ url: 'https://api-gateway-01-hml.dasa.com.br' }],
  'x-apigee-proxies': ['proxy-hml'],
  'x-apigee-products': [{ name: 'vinc-product' }],
  paths: {
    '/ping': {
      post: {
        parameters: [{ name: 'X-Tenant-Id', in: 'header' }],
        responses: {},
      },
    },
  },
}

describe('runSandbox — contrato Fase 2 (destination/headers/pretty/sanitize)', () => {
  const orig = process.env.NODE_ENV
  beforeEach(() => {
    getCatalogItemByIdMock.mockReset()
    loadSpecMock.mockReset()
    mutableEnv.NODE_ENV = 'test'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = orig
  })

  function fetchReturning(map: {
    status?: number
    statusText?: string
    headers?: Record<string, string>
    text?: string
  }): typeof fetch {
    return vi.fn(async () => ({
      status: map.status ?? 200,
      statusText: map.statusText ?? 'OK',
      headers: makeHeaders(map.headers ?? {}),
      text: async () => map.text ?? '',
    })) as unknown as typeof fetch
  }

  it('expõe reasonPhrase, destination e url sanitizada (query removida)', async () => {
    getCatalogItemByIdMock.mockResolvedValueOnce(item)
    loadSpecMock.mockResolvedValueOnce(richSpec)

    const res = await runSandbox(
      user,
      '47',
      { method: 'POST', serverUrl: 'https://api-gateway-01-hml.dasa.com.br', path: '/ping', query: { token: 'secret' } },
      { fetchImpl: fetchReturning({ statusText: 'Created', status: 201 }), dnsLookup: async () => ['34.160.12.34'] },
    )

    expect(res.reasonPhrase).toBe('Created')
    expect(res.statusText).toBe('Created')
    expect(res.url).toBe('https://api-gateway-01-hml.dasa.com.br/ping')
    expect(res.destination.apigeeHost).toBe('api-gateway-01-hml.dasa.com.br')
    expect(res.destination.environment).toBe('hml')
    expect(res.destination.proxies).toEqual(['proxy-hml'])
    expect(res.destination.products).toEqual(['vinc-product'])
    expect(res.destination.operation).toEqual({ method: 'POST', path: '/ping' })
  })

  it('aplica allowlist de headers (corta cookie, permite authorization + header da operação)', async () => {
    getCatalogItemByIdMock.mockResolvedValueOnce(item)
    loadSpecMock.mockResolvedValueOnce(richSpec)
    const fetchImpl = fetchReturning({})

    await runSandbox(
      user,
      '47',
      {
        method: 'POST',
        serverUrl: 'https://api-gateway-01-hml.dasa.com.br',
        path: '/ping',
        headers: {
          Authorization: 'Bearer tok',
          Cookie: 'sid=1',
          'X-Tenant-Id': 'acme',
          'X-Evil': 'no',
        },
      },
      { fetchImpl, dnsLookup: async () => ['34.160.12.34'] },
    )

    const firstCall = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]
    const init = (firstCall?.[1] ?? {}) as RequestInit
    const sent = (init.headers ?? {}) as Record<string, string>
    expect(sent.Authorization).toBe('Bearer tok')
    expect(sent['X-Tenant-Id']).toBe('acme')
    expect(sent.Cookie).toBeUndefined()
    expect(sent['X-Evil']).toBeUndefined()
  })

  it('pretty-print do corpo JSON quando Content-Type é application/json', async () => {
    getCatalogItemByIdMock.mockResolvedValueOnce(item)
    loadSpecMock.mockResolvedValueOnce(richSpec)

    const res = await runSandbox(
      user,
      '47',
      { method: 'POST', serverUrl: 'https://api-gateway-01-hml.dasa.com.br', path: '/ping' },
      {
        fetchImpl: fetchReturning({ headers: { 'content-type': 'application/json' }, text: '{"a":1,"b":2}' }),
        dnsLookup: async () => ['34.160.12.34'],
      },
    )

    expect(res.body).toBe('{\n  "a": 1,\n  "b": 2\n}')
  })

  it('502 com url sanitizada quando o fetch lança antes da resposta', async () => {
    getCatalogItemByIdMock.mockResolvedValueOnce(item)
    loadSpecMock.mockResolvedValueOnce(richSpec)
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNRESET')
    }) as unknown as typeof fetch

    await expect(
      runSandbox(
        user,
        '47',
        { method: 'POST', serverUrl: 'https://api-gateway-01-hml.dasa.com.br', path: '/ping', query: { k: 'v' } },
        { fetchImpl, dnsLookup: async () => ['34.160.12.34'] },
      ),
    ).rejects.toMatchObject({
      statusCode: 502,
      details: { url: 'https://api-gateway-01-hml.dasa.com.br/ping' },
    })
  })
})
