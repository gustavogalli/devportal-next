import { afterEach, describe, expect, it, vi } from 'vitest'

// Espiona parseSpec delegando à implementação real — só conta as invocações,
// para provar que o gate de publicação não parseia a mesma spec duas vezes (#35).
const { parseSpecSpy } = vi.hoisted(() => ({ parseSpecSpy: vi.fn() }))
vi.mock('./spec/parse', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./spec/parse')>()
  return {
    ...actual,
    parseSpec: (content: string | null | undefined) => {
      parseSpecSpy(content)
      return actual.parseSpec(content)
    },
  }
})

import {
  __setApiDocsStoreForTests,
  createApiDocForAdmin,
  getApiDocForAdmin,
  InMemoryApiDocStore,
  listPublishedApiDocs,
  updateApiDocForAdmin,
} from './apiDocsStore'

const validHmlSpec = JSON.stringify({
  openapi: '3.0.3',
  info: { title: 'Node CRUD', version: '1.0.0' },
  servers: [{ url: 'https://api-gateway-01-hml.dasa.com.br' }],
  security: [{ apiKey: [] }],
  components: {
    securitySchemes: { apiKey: { type: 'apiKey', in: 'header', name: 'X-Key' } },
    schemas: { Status: { type: 'object' } },
  },
  paths: {
    '/node-crud/v1/status': {
      get: {
        responses: { '200': { description: 'ok', content: { 'application/json': { schema: { type: 'object' } } } } },
      },
    },
  },
})
const nonHmlGatewayForNegativeTest = 'https://api-gateway-01-' + 'dev.dasa.com.br'

describe('apiDocsStore Node CRUD', () => {
  afterEach(() => {
    __setApiDocsStoreForTests(null)
  })

  it('cria rascunho sem exigir spec OpenAPI', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())

    const created = await createApiDocForAdmin({
      title: 'Node CRUD API',
      slug: 'node-crud-api',
      summary: 'Rascunho',
      apiProducts: ['resultados-product', 'resultados-product'],
      isPublished: false,
    }, 'admin')

    expect(created.id).toBe('1000')
    expect(created.apiProducts).toEqual(['resultados-product'])
    expect(created.isPublished).toBe(false)
    expect(created.version).toBe(1)
  })

  it('bloqueia publicação sem OpenAPI válida HML-only', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())

    await expect(createApiDocForAdmin({
      title: 'API DEV',
      slug: 'api-dev',
      summary: 'Nao pode publicar',
      openapiSpec: JSON.stringify({
        openapi: '3.0.3',
        servers: [{ url: nonHmlGatewayForNegativeTest }],
        paths: { '/x': { get: { responses: { '200': { description: 'ok' } } } } },
      }),
      isPublished: true,
    }, 'admin')).rejects.toMatchObject({
      statusCode: 422,
    })
  })

  it('publica quando OpenAPI aponta para gateway HML e possui paths', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())

    const created = await createApiDocForAdmin({
      title: 'Node CRUD API',
      slug: 'node-crud-api',
      summary: 'Publicada',
      openapiSpec: validHmlSpec,
      isPublished: true,
    }, 'admin')

    expect(created.hasSpec).toBe(true)
    expect(created.quality).toMatchObject({
      status: 'pass',
      pathCount: 1,
      serverUrls: ['https://api-gateway-01-hml.dasa.com.br'],
    })
  })

  it('edita API Doc seed e incrementa versão sem depender de Drupal', async () => {
    __setApiDocsStoreForTests(InMemoryApiDocStore.seeded())

    const updated = await updateApiDocForAdmin('47', {
      summary: 'Resumo editado no Node',
      isPublished: false,
    }, 'admin')

    expect(updated.id).toBe('47')
    expect(updated.summary).toBe('Resumo editado no Node')
    expect(updated.isPublished).toBe(false)
    expect(updated.version).toBe(2)
    expect((await getApiDocForAdmin('47'))?.summary).toBe('Resumo editado no Node')
  })

  it('lista publicamente apenas docs publicados', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())

    await createApiDocForAdmin({
      title: 'Draft API',
      slug: 'draft-api',
      isPublished: false,
    }, 'admin')
    await createApiDocForAdmin({
      title: 'Published API',
      slug: 'published-api',
      openapiSpec: validHmlSpec,
      isPublished: true,
    }, 'admin')

    expect((await listPublishedApiDocs()).map((doc) => doc.slug)).toEqual(['published-api'])
  })

  it('persiste e devolve categories (dedupe) e imageUrl (normalizado)', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())

    const created = await createApiDocForAdmin({
      title: 'Com categorias',
      slug: 'com-categorias',
      categories: ['Resultados', 'Resultados', '  Agendamento  '],
      imageUrl: '  https://img/x.png  ',
      isPublished: false,
    }, 'admin')

    expect(created.categories).toEqual(['Resultados', 'Agendamento'])
    expect(created.imageUrl).toBe('https://img/x.png')
    expect((await getApiDocForAdmin(created.id))?.categories).toEqual(['Resultados', 'Agendamento'])
  })

  it('publicar exige spec completa (security + schemas) — gate de publicação', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())

    await expect(createApiDocForAdmin({
      title: 'Incompleta HML',
      slug: 'incompleta-hml',
      // aponta para gateway HML (passa o gate HML) mas sem security/schemas
      openapiSpec: JSON.stringify({
        openapi: '3.0.3',
        servers: [{ url: 'https://api-gateway-01-hml.dasa.com.br' }],
        paths: { '/x': { get: { responses: { '200': { description: 'ok' } } } } },
      }),
      isPublished: true,
    }, 'admin')).rejects.toMatchObject({ statusCode: 422 })
  })

  it('rejeita imageUrl com scheme perigoso (javascript:)', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())
    await expect(createApiDocForAdmin({
      title: 'X', slug: 'x-img', imageUrl: 'javascript:alert(1)', isPublished: false,
    }, 'admin')).rejects.toMatchObject({ statusCode: 422 })
  })

  it('valida a spec já no rascunho: malformada → 422', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())
    await expect(createApiDocForAdmin({
      title: 'X', slug: 'x-bad', openapiSpec: '{"openapi": "3.0.0"', isPublished: false,
    }, 'admin')).rejects.toMatchObject({ statusCode: 422 })
  })

  it('valida a spec já no rascunho: sem paths → 422', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())
    await expect(createApiDocForAdmin({
      title: 'X', slug: 'x-nopaths', openapiSpec: JSON.stringify({ openapi: '3.0.0' }), isPublished: false,
    }, 'admin')).rejects.toMatchObject({ statusCode: 422 })
  })

  it('não parseia a spec duas vezes no gate de publicação (#35)', async () => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())
    parseSpecSpy.mockClear()

    await createApiDocForAdmin({
      title: 'Single parse',
      slug: 'single-parse',
      openapiSpec: validHmlSpec,
      isPublished: true,
    }, 'admin')

    // assertPublishable parseava 2x (qualityForSpec + buildQualityGate) sobre a
    // mesma spec (até 4 MiB). Agora parseia 1x e reusa o objeto nos dois gates.
    // O fluxo de create ainda parseia em validateSpecInput e no quality do store,
    // mas nunca mais de uma vez por etapa → no máximo 3 no total.
    expect(parseSpecSpy.mock.calls.length).toBeLessThanOrEqual(3)
  })
})
