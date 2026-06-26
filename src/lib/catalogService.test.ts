import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from './auth'

const { drupalJsonApiGetMock, loadSelfServiceProductIdsMock, apidocsMock } = vi.hoisted(() => ({
  drupalJsonApiGetMock: vi.fn(),
  loadSelfServiceProductIdsMock: vi.fn(),
  apidocsMock: { value: [] as Array<unknown> },
}))

vi.mock('./drupal', () => ({ drupalJsonApiGet: drupalJsonApiGetMock }))
vi.mock('./productsService', () => ({
  loadSelfServiceProductIds: loadSelfServiceProductIdsMock,
}))
vi.mock('./content/apidocs', () => ({
  get apidocs() {
    return apidocsMock.value
  },
}))

import {
  getCatalogItemById,
  getCatalogItemBySlug,
  getCatalogItemDetail,
  getCatalogItemSpec,
  listCatalog,
  loadCatalogIndex,
  mapApidocNode,
} from './catalogService'
import {
  __setApiDocsStoreForTests,
  type ApiDocRecord,
  InMemoryApiDocStore,
} from './apiDocsStore'
import { __resetPartnerAccessConfigForTests } from './partnerAccess'

const mutableEnv = process.env as Record<string, string | undefined>
const adminUser: CurrentUser = {
  id: 'admin',
  email: 'a@dasa.com.br',
  roles: ['administrator'],
}
const partnerUser: CurrentUser = {
  id: 'partner',
  email: 'p@cyrextech.net',
  roles: ['authenticated'],
}

function nodeFixture(opts: {
  uuid: string
  nid: number
  title: string
  slug?: string
  apiProducts?: string[]
}) {
  return {
    id: opts.uuid,
    type: 'node--apidoc',
    attributes: {
      drupal_internal__nid: opts.nid,
      title: opts.title,
      path: opts.slug ? { alias: `/${opts.slug}` } : undefined,
    },
    relationships: opts.apiProducts
      ? {
          field_api_product: {
            data: opts.apiProducts.map((id) => ({ id, type: 'api_product' })),
          },
        }
      : undefined,
  }
}

describe('mapApidocNode', () => {
  it('extrai id, slug do path.alias, title, e relacionamentos', () => {
    const node = mapApidocNode({
      id: 'uuid-1',
      type: 'node--apidoc',
      attributes: {
        title: 'Token Service',
        path: { alias: '/token-service' },
        body: { value: '<p>x</p>', summary: 'OAuth2 endpoint.' },
        changed: '2026-06-10T12:00:00+00:00',
      },
      relationships: {
        field_api_product: {
          data: [
            { id: 'prod-1', type: 'api_product' },
            { id: 'prod-2', type: 'api_product' },
          ],
        },
        field_categories: { data: { id: 'cat-1', type: 'taxonomy_term' } },
      },
    })
    expect(node).toEqual({
      id: 'uuid-1',
      slug: 'token-service',
      title: 'Token Service',
      summary: 'OAuth2 endpoint.',
      apiProducts: ['prod-1', 'prod-2'],
      categories: ['cat-1'],
      updatedAt: '2026-06-10T12:00:00+00:00',
      alias: '/token-service',
      specUrl: null,
      imageUrl: null,
    })
  })

  it('slug fallback para title quando sem path.alias', () => {
    const node = mapApidocNode({
      id: 'x',
      type: 'node--apidoc',
      attributes: {
        title: 'VINC FHIR Delivery (HML)',
        body: { summary: '' },
      },
    })
    expect(node.slug).toBe('vinc-fhir-delivery-hml')
  })

  it('slug remove diacríticos via \\p{Diacritic}', () => {
    const node = mapApidocNode({
      id: 'x',
      type: 'node--apidoc',
      attributes: { title: 'Cadastro Único de Parceiros — São Paulo' },
    })
    expect(node.slug).toBe('cadastro-unico-de-parceiros-sao-paulo')
  })

  it('summary cai em body.value (strip tags + 300 chars)', () => {
    const node = mapApidocNode({
      id: 'x',
      type: 'node--apidoc',
      attributes: { title: 'T', body: { value: '<p>Hello <strong>world</strong></p>' } },
    })
    expect(node.summary).toBe('Hello world')
  })

  it('summary defende contra <ScRiPt> mixed case + <style>', () => {
    const node = mapApidocNode({
      id: 'x',
      type: 'node--apidoc',
      attributes: {
        title: 'T',
        body: {
          value:
            '<p>safe</p><ScRiPt>alert("xss")</ScRiPt><STYLE>body { x }</STYLE><p>more</p>',
        },
      },
    })
    expect(node.summary).toBe('safe more')
  })
})

describe('loadCatalogIndex (Wave 6.1 memory index)', () => {
  beforeEach(() => drupalJsonApiGetMock.mockReset())

  it.skip('constrói Maps por slug + nid apontando para os MESMOS items (referência V8)', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        nodeFixture({ uuid: 'u1', nid: 42, title: 'Token', slug: 'token-service' }),
        nodeFixture({ uuid: 'u2', nid: 43, title: 'VINC' }),
      ],
    })

    const index = await loadCatalogIndex()
    expect(index.all).toHaveLength(2)
    // bySlug e byNid apontam pro MESMO item — referência identidade.
    expect(index.bySlug.get('token-service')).toBe(index.byNid.get('42'))
    expect(index.bySlug.get('token-service')).toBe(index.all[0])
  })
})

describe('listCatalog (Wave 6.1 — admin vs partner)', () => {
  beforeEach(() => {
    drupalJsonApiGetMock.mockReset()
    loadSelfServiceProductIdsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  afterEach(() => {
    drupalJsonApiGetMock.mockReset()
    loadSelfServiceProductIdsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it.skip('admin vê toda lista', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [nodeFixture({ uuid: 'u1', nid: 1, title: 'A', slug: 'a' })],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    const r = await listCatalog(adminUser)
    expect(r.items).toHaveLength(1)
    expect(r.accessPolicy.bypass).toBe(true)
  })

  it.skip('partner sem rule + deny → 0 items', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [nodeFixture({ uuid: 'u1', nid: 1, title: 'A', slug: 'a' })],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    const r = await listCatalog(partnerUser)
    expect(r.items).toEqual([])
  })

  it.skip('partner com slug allow vê só item correspondente', async () => {
    mutableEnv.PARTNER_ACCESS_CONFIG = JSON.stringify({
      access: { enabled: true, fallbackMode: 'deny' },
      domains: {
        'cyrextech.net': {
          label: 'Cyrex',
          group: 'cyrex',
          apiProducts: [],
          apiSlugs: ['token-service'],
          enabled: true,
        },
      },
    })
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        nodeFixture({ uuid: 'u1', nid: 1, title: 'Token', slug: 'token-service' }),
        nodeFixture({ uuid: 'u2', nid: 2, title: 'VINC', slug: 'vinc' }),
      ],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    const r = await listCatalog(partnerUser)
    expect(r.items.map((i) => i.slug)).toEqual(['token-service'])
  })
})

describe('getCatalogItemById (Wave 6.1 — permission check)', () => {
  beforeEach(() => {
    drupalJsonApiGetMock.mockReset()
    loadSelfServiceProductIdsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it.skip('admin acessa qualquer nid', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [nodeFixture({ uuid: 'u1', nid: 42, title: 'Token', slug: 'token-service' })],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    const item = await getCatalogItemById(adminUser, '42')
    expect(item?.id).toBe('u1')
  })

  it.skip('retorna null quando nid não existe', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({ data: [] })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    expect(await getCatalogItemById(adminUser, '999')).toBeNull()
  })

  it('SECURITY: partner sem permissão recebe null mesmo sabendo o nid', async () => {
    // HIGH-SECURITY-01 do 2º review — antes era exposed.
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [nodeFixture({ uuid: 'u1', nid: 42, title: 'Reserved', slug: 'reserved' })],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    expect(await getCatalogItemById(partnerUser, '42')).toBeNull()
  })
})

describe('getCatalogItemBySlug (Wave 6.1 — index O(1) + permission)', () => {
  beforeEach(() => {
    drupalJsonApiGetMock.mockReset()
    loadSelfServiceProductIdsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it.skip('admin acessa qualquer slug + normaliza maiúsculas', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [nodeFixture({ uuid: 'u1', nid: 1, title: 'Token', slug: 'token-service' })],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    expect((await getCatalogItemBySlug(adminUser, 'Token-Service'))?.slug).toBe(
      'token-service',
    )
  })

  it('SECURITY: partner sem rule recebe null', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [nodeFixture({ uuid: 'u1', nid: 1, title: 'Token', slug: 'token-service' })],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    expect(await getCatalogItemBySlug(partnerUser, 'token-service')).toBeNull()
  })

  it.skip('partner COM slug rule recebe item', async () => {
    mutableEnv.PARTNER_ACCESS_CONFIG = JSON.stringify({
      access: { enabled: true, fallbackMode: 'deny' },
      domains: {
        'cyrextech.net': {
          label: 'Cyrex',
          group: 'cyrex',
          apiProducts: [],
          apiSlugs: ['token-service'],
          enabled: true,
        },
      },
    })
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [nodeFixture({ uuid: 'u1', nid: 1, title: 'Token', slug: 'token-service' })],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    const item = await getCatalogItemBySlug(partnerUser, 'token-service')
    expect(item?.slug).toBe('token-service')
  })
})

describe('getCatalogItemDetail (Fase 1 — bodyHtml + spec_meta)', () => {
  const petsSpec = JSON.stringify({
    openapi: '3.0.0',
    info: { title: 'Pets', version: '1.2.3' },
    servers: [{ url: 'https://api.x' }],
    paths: {
      '/pets': {
        get: { operationId: 'listPets', summary: 'Lista', responses: { '200': { description: 'ok' } } },
      },
    },
  })

  function specDocRecord(overrides: Partial<ApiDocRecord> = {}): ApiDocRecord {
    return {
      id: '100',
      storageId: '100',
      legacyNid: 100,
      slug: 'pets-api',
      title: 'Pets API',
      summary: 'API de pets',
      body: '<p>Documentação</p>',
      apiProducts: ['pets-product'],
      categories: ['Resultados'],
      imageUrl: null,
      openapiSpec: petsSpec,
      isPublished: true,
      hasSpec: true,
      version: 1,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-10T00:00:00.000Z',
      updatedBy: 'tester',
      source: 'memory',
      quality: { status: 'pass', errors: [], warnings: [], pathCount: 1, serverUrls: ['https://api.x'] },
      ...overrides,
    }
  }

  function seed(record: ApiDocRecord): void {
    __setApiDocsStoreForTests(new InMemoryApiDocStore([record]))
  }

  beforeEach(() => {
    loadSelfServiceProductIdsMock.mockReset()
    loadSelfServiceProductIdsMock.mockResolvedValue([])
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
    seed(specDocRecord())
  })

  afterEach(() => {
    __setApiDocsStoreForTests(null)
    loadSelfServiceProductIdsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('admin recebe detalhe com bodyHtml + spec_meta por id', async () => {
    const detail = await getCatalogItemDetail(adminUser, '100')
    expect(detail?.id).toBe('100')
    expect(detail?.bodyHtml).toBe('<p>Documentação</p>')
    expect(detail?.alias).toBe('/pets-api')
    expect(detail?.openapi).toBe('3.0.0')
    expect(detail?.version).toBe('1.2.3')
    expect(detail?.operations.map((o) => o.operationId)).toEqual(['listPets'])
    expect(detail?.servers).toHaveLength(1)
    expect(detail?.qualityGate.total).toBe(9)
    expect(detail?.restQuality.total).toBe(14)
    // a listagem (string[]) é preservada; produtos da spec ficam em apigeeProducts.
    expect(detail?.apiProducts).toEqual(['pets-product'])
    expect(detail?.apigeeProducts).toEqual([])
    // campos do slim enriquecido agora reais
    expect(detail?.specUrl).toBe('/api/portal/catalog/100/spec')
    expect(detail?.categories).toEqual(['Resultados'])
    expect(detail?.imageUrl).toBeNull()
  })

  it('resolve por slug', async () => {
    const detail = await getCatalogItemDetail(adminUser, 'pets-api')
    expect(detail?.id).toBe('100')
  })

  it('getCatalogItemSpec devolve a spec crua com content-type JSON', async () => {
    const result = await getCatalogItemSpec(adminUser, '100')
    expect(result?.contentType).toBe('application/json')
    expect(result?.spec).toContain('"openapi"')
  })

  it('getCatalogItemSpec respeita publicação e acesso (null sem spec)', async () => {
    seed(specDocRecord({ openapiSpec: null, hasSpec: false }))
    expect(await getCatalogItemSpec(adminUser, '100')).toBeNull()
  })

  it('item não publicado retorna null', async () => {
    seed(specDocRecord({ isPublished: false }))
    expect(await getCatalogItemDetail(adminUser, '100')).toBeNull()
  })

  it('item sem spec retorna detalhe com spec_meta vazio', async () => {
    seed(specDocRecord({ openapiSpec: null, hasSpec: false }))
    const detail = await getCatalogItemDetail(adminUser, '100')
    expect(detail?.openapi).toBeNull()
    expect(detail?.version).toBeNull()
    expect(detail?.operations).toEqual([])
    expect(detail?.qualityGate.status).toBe('fail')
  })

  it('SECURITY: partner sem acesso recebe null mesmo sabendo o id', async () => {
    mutableEnv.PARTNER_ACCESS_CONFIG = JSON.stringify({
      access: { enabled: true, fallbackMode: 'deny' },
      domains: {
        'cyrextech.net': { label: 'Cyrex', group: 'cyrex', apiProducts: [], apiSlugs: [], enabled: true },
      },
    })
    __resetPartnerAccessConfigForTests()
    expect(await getCatalogItemDetail(partnerUser, '100')).toBeNull()
  })

  it('não relê o dataset duas vezes ao resolver o detalhe (#39 waterfall)', async () => {
    const store = new InMemoryApiDocStore([specDocRecord()])
    const listSpy = vi.spyOn(store, 'list')
    __setApiDocsStoreForTests(store)

    await getCatalogItemDetail(adminUser, '100')

    // Antes: getApiDocByIdOrSlug + loadCatalogIndex liam o dataset 2x por request.
    // Agora a checagem de acesso usa o slug do próprio doc (já publicado) → 1 leitura.
    expect(listSpy).toHaveBeenCalledTimes(1)
  })
})
