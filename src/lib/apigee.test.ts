import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// `vi.mock` é hoisted acima dos imports — usamos `vi.hoisted` para que o
// `requestMock` esteja disponível dentro da factory sem ReferenceError em
// tempo de carga do módulo.
const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }))

vi.mock('google-auth-library', () => {
  // `new GoogleAuth(...)` precisa de constructor real — arrow function não
  // serve (sem [[Construct]]). Usar classe ES.
  class GoogleAuthMock {
    async getClient(): Promise<{ request: typeof requestMock }> {
      return { request: requestMock }
    }
  }
  return { GoogleAuth: GoogleAuthMock }
})

import {
  __clearApigeeCacheForTests,
  __resetApigeeAuthForTests,
  getDeveloperApp,
  listApiProducts,
  listDeveloperApps,
  type ListApiProductsResponse,
} from './apigee'
import { __resetEnvForTests } from './env'

const mutableEnv = process.env as Record<string, string | undefined>

describe('listApiProducts', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_ENV = 'hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    for (const key of Object.keys(mutableEnv)) delete mutableEnv[key]
    Object.assign(mutableEnv, originalEnv)
  })

  it('constrói a URL canônica e retorna o response com chave apiProduct (singular)', async () => {
    // Forma real do response confirmada via spike 2026-06-15 contra HML.
    const fakeResponse: ListApiProductsResponse = {
      apiProduct: [
        { name: 'token-service-product', displayName: 'Token Service' },
        { name: 'vinc-interop-api-exams-product' },
      ],
    }
    requestMock.mockResolvedValueOnce({ data: fakeResponse })

    const result = await listApiProducts({ expand: true, count: 25 })

    expect(result).toEqual(fakeResponse)
    expect(requestMock).toHaveBeenCalledTimes(1)
    const call = requestMock.mock.calls[0]?.[0] as {
      url: string
      method: string
      timeout: number
    }
    expect(call.method).toBe('GET')
    expect(call.timeout).toBe(10_000)
    expect(call.url).toBe(
      'https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/apiproducts?expand=true&count=25',
    )
  })

  it('omite expand e count quando não passados (Apigee retorna lista enxuta só com names)', async () => {
    requestMock.mockResolvedValueOnce({ data: { apiProduct: [] } })

    await listApiProducts()

    const call = requestMock.mock.calls[0]?.[0] as { url: string }
    expect(call.url).toBe(
      'https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/apiproducts',
    )
  })

  it('propaga erros HTTP do google-auth-library', async () => {
    requestMock.mockRejectedValueOnce(new Error('403 PERMISSION_DENIED'))

    await expect(listApiProducts()).rejects.toThrow(/PERMISSION_DENIED/)
  })

  it('falha rapidamente se APIGEE_ORG não estiver definido', async () => {
    delete mutableEnv.APIGEE_ORG
    __resetEnvForTests()

    await expect(listApiProducts()).rejects.toThrow(/APIGEE_ORG is required/)
    expect(requestMock).not.toHaveBeenCalled()
  })

  it('reaproveita a instância GoogleAuth cacheada entre chamadas', async () => {
    requestMock.mockResolvedValue({ data: { apiProduct: [] } })

    // Distintas URLs (count diferente) — pula cache de response.
    await listApiProducts({ count: 1 })
    await listApiProducts({ count: 2 })

    expect(requestMock).toHaveBeenCalledTimes(2)
  })
})

describe('listApiProducts cache (Wave 5.5)', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    for (const key of Object.keys(mutableEnv)) delete mutableEnv[key]
    Object.assign(mutableEnv, originalEnv)
  })

  it('chamadas idênticas dentro do TTL reusam cache (1 fetch)', async () => {
    requestMock.mockResolvedValue({ data: { apiProduct: [{ name: 'p1' }] } })
    await listApiProducts({ expand: true })
    await listApiProducts({ expand: true })
    await listApiProducts({ expand: true })
    expect(requestMock).toHaveBeenCalledTimes(1)
  })

  it('chamadas com options diferentes batem URLs diferentes (cache key isolado)', async () => {
    requestMock.mockResolvedValue({ data: { apiProduct: [] } })
    await listApiProducts({ count: 10 })
    await listApiProducts({ count: 100 })
    expect(requestMock).toHaveBeenCalledTimes(2)
  })

  it('__clearApigeeCacheForTests força refetch', async () => {
    requestMock.mockResolvedValue({ data: { apiProduct: [] } })
    await listApiProducts()
    __clearApigeeCacheForTests()
    await listApiProducts()
    expect(requestMock).toHaveBeenCalledTimes(2)
  })
})

describe('listDeveloperApps (Wave 5)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('encoda email e passa expand=true', async () => {
    requestMock.mockResolvedValueOnce({ data: { app: [] } })
    await listDeveloperApps('user+tag@cyrextech.net', { expand: true })
    const call = requestMock.mock.calls[0]?.[0] as { url: string }
    expect(call.url).toBe(
      'https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/developers/user%2Btag%40cyrextech.net/apps?expand=true',
    )
  })

  it('apps NÃO cacheados (cada chamada faz request)', async () => {
    requestMock.mockResolvedValue({ data: { app: [] } })
    await listDeveloperApps('x@y.com')
    await listDeveloperApps('x@y.com')
    expect(requestMock).toHaveBeenCalledTimes(2)
  })
})

describe('apigeeMutate retry 429/503 (Wave 7.1.1 fix)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('retry em 429 e sucede na 2ª tentativa', async () => {
    const err429 = Object.assign(new Error('rate limited'), {
      response: { status: 429, headers: { 'retry-after': '0' } },
    })
    requestMock.mockRejectedValueOnce(err429)
    requestMock.mockResolvedValueOnce({ data: { appId: 'uuid', name: 'a' } })

    // listDeveloperApps faz GET (não retry). Importamos createDeveloperApp p/ testar mutation retry.
    const { createDeveloperApp } = await import('./apigee')
    const result = await createDeveloperApp('e@x.com', { name: 'a', apiProducts: [] })
    expect(result.appId).toBe('uuid')
    expect(requestMock).toHaveBeenCalledTimes(2)
  })

  it('NÃO retry em 4xx que NÃO é 429 (ex: 400 invalid body)', async () => {
    const err400 = Object.assign(new Error('bad request'), { response: { status: 400 } })
    requestMock.mockRejectedValueOnce(err400)

    const { createDeveloperApp } = await import('./apigee')
    await expect(
      createDeveloperApp('e@x.com', { name: 'a', apiProducts: [] }),
    ).rejects.toMatchObject({ response: { status: 400 } })
    expect(requestMock).toHaveBeenCalledTimes(1)
  })
})

describe('createDeveloper (provisionamento no signup — Fase 7 #17)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('faz POST .../developers com o corpo do developer', async () => {
    requestMock.mockResolvedValueOnce({ data: { developerId: 'dev-1', email: 'e@x.com' } })
    const { createDeveloper } = await import('./apigee')
    const result = await createDeveloper({
      email: 'e@x.com',
      userName: 'e.user',
      firstName: 'E',
      lastName: 'User',
    })
    expect(result.developerId).toBe('dev-1')
    const call = requestMock.mock.calls[0]?.[0]
    expect(call.method).toBe('POST')
    expect(call.url).toBe('https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/developers')
    expect(JSON.parse(call.body)).toEqual({
      email: 'e@x.com',
      userName: 'e.user',
      firstName: 'E',
      lastName: 'User',
    })
  })

  it('propaga falha 400 sem retry (corpo inválido)', async () => {
    const err400 = Object.assign(new Error('bad request'), { response: { status: 400 } })
    requestMock.mockRejectedValueOnce(err400)
    const { createDeveloper } = await import('./apigee')
    await expect(
      createDeveloper({ email: 'e@x.com', userName: 'u', firstName: 'F', lastName: 'L' }),
    ).rejects.toMatchObject({ response: { status: 400 } })
    expect(requestMock).toHaveBeenCalledTimes(1)
  })
})

describe('getDeveloper caching (Wave 7.1.1 fix C.1)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('chamadas consecutivas com mesmo email = 1 fetch (cache hit)', async () => {
    const { getDeveloper } = await import('./apigee')
    requestMock.mockResolvedValue({ data: { email: 'e@x.com', developerId: 'd1' } })

    await getDeveloper('e@x.com')
    await getDeveloper('e@x.com')
    await getDeveloper('e@x.com')

    expect(requestMock).toHaveBeenCalledTimes(1)
  })

  it('emails diferentes = cache keys diferentes', async () => {
    const { getDeveloper } = await import('./apigee')
    requestMock.mockResolvedValue({ data: { email: 'x' } })

    await getDeveloper('a@x.com')
    await getDeveloper('b@x.com')

    expect(requestMock).toHaveBeenCalledTimes(2)
  })
})

describe('Cache invalidation granular (Wave 7.1.1 fix A.1)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('createDeveloperApp NÃO invalida cache de apiproducts', async () => {
    const { listApiProducts, createDeveloperApp } = await import('./apigee')
    requestMock.mockResolvedValue({ data: { apiProduct: [] } })
    await listApiProducts() // popula cache de products
    requestMock.mockResolvedValue({ data: { appId: 'a' } })
    await createDeveloperApp('e@x.com', { name: 'a', apiProducts: [] }) // muta apps
    requestMock.mockClear()
    await listApiProducts() // 2ª chamada — deve vir do cache
    expect(requestMock).not.toHaveBeenCalled()
  })

  it('createDeveloperApp invalida cache do developer afetado', async () => {
    const { getDeveloper, createDeveloperApp } = await import('./apigee')
    requestMock.mockResolvedValue({ data: { email: 'e@x.com' } })
    await getDeveloper('e@x.com') // popula
    requestMock.mockResolvedValue({ data: { appId: 'a' } })
    await createDeveloperApp('e@x.com', { name: 'a', apiProducts: [] })
    requestMock.mockClear()
    requestMock.mockResolvedValue({ data: { email: 'e@x.com' } })
    await getDeveloper('e@x.com') // deve refetchar
    expect(requestMock).toHaveBeenCalledTimes(1)
  })
})

describe('revokeDeveloperAppCredential (Wave 7.2 — TDD)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('POST com ?action=revoke + encodings corretos', async () => {
    const { revokeDeveloperAppCredential } = await import('./apigee')
    requestMock.mockResolvedValueOnce({
      data: { consumerKey: 'k1', status: 'revoked' },
    })

    const result = await revokeDeveloperAppCredential('dev@x.com', 'my-app', 'consumer-key-abc')

    expect(result.status).toBe('revoked')
    const call = requestMock.mock.calls[0]?.[0] as { url: string; method: string; body?: string }
    expect(call.method).toBe('POST')
    expect(call.url).toBe(
      'https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/developers/dev%40x.com/apps/my-app/keys/consumer-key-abc?action=revoke',
    )
    // Apigee revoke é action via query; sem body.
    expect(call.body).toBeUndefined()
  })

  it('retry em 503 (mutação)', async () => {
    const { revokeDeveloperAppCredential } = await import('./apigee')
    const err503 = Object.assign(new Error('unavailable'), { response: { status: 503 } })
    requestMock.mockRejectedValueOnce(err503)
    requestMock.mockResolvedValueOnce({ data: { consumerKey: 'k', status: 'revoked' } })

    const r = await revokeDeveloperAppCredential('e@x.com', 'a', 'k')
    expect(r.status).toBe('revoked')
    expect(requestMock).toHaveBeenCalledTimes(2)
  })
})

describe('deleteDeveloperAppCredential (Wave 7.2 — TDD)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('DELETE /keys/{key} com encoding', async () => {
    const { deleteDeveloperAppCredential } = await import('./apigee')
    requestMock.mockResolvedValueOnce({ data: { consumerKey: 'k', status: 'deleted' } })

    await deleteDeveloperAppCredential('dev@x.com', 'my-app', 'k abc')

    const call = requestMock.mock.calls[0]?.[0] as { url: string; method: string }
    expect(call.method).toBe('DELETE')
    expect(call.url).toBe(
      'https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/developers/dev%40x.com/apps/my-app/keys/k%20abc',
    )
  })

  it('propaga 404 quando key não existe', async () => {
    const { deleteDeveloperAppCredential } = await import('./apigee')
    requestMock.mockRejectedValueOnce(
      Object.assign(new Error('not found'), { response: { status: 404 } }),
    )
    await expect(
      deleteDeveloperAppCredential('e@x.com', 'a', 'ghost'),
    ).rejects.toMatchObject({ response: { status: 404 } })
  })
})

describe('getDeveloperApp (Wave 6)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('constrói URL com developer + app encodados', async () => {
    requestMock.mockResolvedValueOnce({
      data: { appId: 'uuid-1', name: 'my-app', status: 'approved' },
    })
    const app = await getDeveloperApp('dev@cyrextech.net', 'my-app')
    expect(app.appId).toBe('uuid-1')
    const call = requestMock.mock.calls[0]?.[0] as { url: string }
    expect(call.url).toBe(
      'https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/developers/dev%40cyrextech.net/apps/my-app',
    )
  })

  it('encoda appName com caracteres especiais', async () => {
    requestMock.mockResolvedValueOnce({ data: { name: 'a b' } })
    await getDeveloperApp('x@y.com', 'a b')
    const call = requestMock.mock.calls[0]?.[0] as { url: string }
    expect(call.url).toContain('/apps/a%20b')
  })
})

describe('generateDeveloperAppCredential (Fase 4 — createCredential)', () => {
  beforeEach(() => {
    __resetApigeeAuthForTests()
    __clearApigeeCacheForTests()
    __resetEnvForTests()
    requestMock.mockReset()
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_API_BASE = 'https://apigee.googleapis.com/v1'
    mutableEnv.NODE_ENV = 'development'
  })

  it('keys/create: consumerKey/secret no body (cliente gera) + encoding', async () => {
    const { generateDeveloperAppCredential } = await import('./apigee')
    requestMock.mockResolvedValueOnce({
      data: { consumerKey: 'ck', consumerSecret: 'cs', status: 'approved' },
    })

    const cred = await generateDeveloperAppCredential('dev@x.com', 'my-app', {
      consumerKey: 'ck',
      consumerSecret: 'cs',
    })

    expect(cred.consumerKey).toBe('ck')
    const call = requestMock.mock.calls[0]?.[0] as {
      url: string
      method: string
      body?: string
    }
    expect(call.method).toBe('POST')
    expect(call.url).toBe(
      'https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/developers/dev%40x.com/apps/my-app/keys/create',
    )
    expect(JSON.parse(call.body ?? '{}')).toEqual({ consumerKey: 'ck', consumerSecret: 'cs' })
  })

  it('addApiProductsToDeveloperAppKey: 2º passo vincula products na key', async () => {
    const { addApiProductsToDeveloperAppKey } = await import('./apigee')
    requestMock.mockResolvedValueOnce({ data: { consumerKey: 'ck', status: 'approved' } })
    await addApiProductsToDeveloperAppKey('dev@x.com', 'my-app', 'ck', [
      'p1',
      'token-service-product',
    ])
    const call = requestMock.mock.calls[0]?.[0] as { url: string; method: string; body?: string }
    expect(call.method).toBe('POST')
    expect(call.url).toBe(
      'https://apigee.googleapis.com/v1/organizations/prj-apigee-diag-hml/developers/dev%40x.com/apps/my-app/keys/ck',
    )
    expect(JSON.parse(call.body ?? '{}')).toEqual({
      apiProducts: ['p1', 'token-service-product'],
    })
  })

  it('encoda appName com espaço', async () => {
    const { generateDeveloperAppCredential } = await import('./apigee')
    requestMock.mockResolvedValueOnce({ data: { consumerKey: 'k' } })
    await generateDeveloperAppCredential('x@y.com', 'a b', { consumerKey: 'k', consumerSecret: 's' })
    const call = requestMock.mock.calls[0]?.[0] as { url: string }
    expect(call.url).toContain('/apps/a%20b/keys/create')
  })

  it('retry em 503 (mutação)', async () => {
    const { generateDeveloperAppCredential } = await import('./apigee')
    const err503 = Object.assign(new Error('unavailable'), { response: { status: 503 } })
    requestMock.mockRejectedValueOnce(err503)
    requestMock.mockResolvedValueOnce({ data: { consumerKey: 'k', status: 'approved' } })

    const r = await generateDeveloperAppCredential('e@x.com', 'a', {
      consumerKey: 'k',
      consumerSecret: 's',
    })
    expect(r.consumerKey).toBe('k')
    expect(requestMock).toHaveBeenCalledTimes(2)
  })
})
