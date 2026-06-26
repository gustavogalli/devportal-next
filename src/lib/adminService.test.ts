import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { listApiProductsMock, drupalJsonApiGetMock, listPendingApprovalMock, listAllMock, listContentForAdminMock, apidocsMock } = vi.hoisted(() => ({
  listApiProductsMock: vi.fn(),
  drupalJsonApiGetMock: vi.fn(),
  listPendingApprovalMock: vi.fn(),
  listAllMock: vi.fn(),
  listContentForAdminMock: vi.fn(),
  apidocsMock: {
    value: [] as Array<{
      nid: number
      title: string
      slug: string
      summary: string
      body: string
      apiProducts: string[]
      legacyAlias: string
      isPublished: boolean
      hasSpec: boolean
    }>,
  },
}))

vi.mock('./apigee', () => ({ listApiProducts: listApiProductsMock }))
vi.mock('./drupal', () => ({ drupalJsonApiGet: drupalJsonApiGetMock }))
vi.mock('./usersStore', () => ({
  usersStore: { listPendingApproval: listPendingApprovalMock, listAll: listAllMock },
}))
vi.mock('./content/apidocs', () => ({
  get apidocs() {
    return apidocsMock.value
  },
}))
vi.mock('./content/store', () => ({ listContentForAdmin: listContentForAdminMock }))

import {
  adminSections,
  catalogCoverage,
  contentTypes,
  createAdminCatalogItem,
  enabledModuleSummary,
  getAdminCatalogItem,
  getAdminCatalogList,
  getAdminOverview,
  getAdminPartnerAccess,
  getAdminPlatformSync,
  getAdminUsers,
  qualityGateForNode,
  runAdminPlatformSyncDiscovery,
  updateAdminCatalogItem,
  type AdminCatalogItem,
} from './adminService'
import { __setApiDocsStoreForTests, InMemoryApiDocStore, type ApiDocRecord } from './apiDocsStore'
import type { Product } from './productsService'
import { __resetPartnerAccessConfigForTests } from './partnerAccess'

const mutableEnv = process.env as Record<string, string | undefined>

describe('getAdminPartnerAccess (AD8)', () => {
  beforeEach(() => {
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
    listPendingApprovalMock.mockReset()
    listPendingApprovalMock.mockResolvedValue([])
  })
  afterEach(() => {
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('retorna config + pendingApprovals=[] quando não há contas pendentes', async () => {
    const r = await getAdminPartnerAccess()
    expect(r.config.access).toBeDefined()
    expect(r.pendingApprovals).toEqual([])
    expect(r.pendingApprovalsNote).toMatch(/Sem aprovações pendentes/)
  })

  it('resolve domínio/grupo/label/aprovador para cada conta pendente', async () => {
    mutableEnv.PARTNER_ACCESS_CONFIG = JSON.stringify({
      domains: {
        'fulano.com.br': {
          label: 'Parceiro Fulano',
          group: 'grupo-fulano',
          approverEmail: 'aprovador@dasa.com.br',
          apiProducts: ['p'],
          apiSlugs: ['s'],
          enabled: true,
        },
      },
    })
    listPendingApprovalMock.mockResolvedValueOnce([
      {
        id: 'u-99',
        email: 'novo@fulano.com.br',
        username: 'novo',
        roles: ['authenticated'],
        createdAt: new Date('2026-06-20T10:00:00.000Z'),
      },
    ])
    const r = await getAdminPartnerAccess()
    expect(r.pendingApprovals).toHaveLength(1)
    expect(r.pendingApprovals[0]).toMatchObject({
      uid: 'u-99',
      email: 'novo@fulano.com.br',
      username: 'novo',
      createdAt: '2026-06-20T10:00:00.000Z',
      domain: 'fulano.com.br',
      partnerLabel: 'Parceiro Fulano',
      group: 'grupo-fulano',
      approverEmail: 'aprovador@dasa.com.br',
    })
    expect(r.pendingApprovalsNote).toMatch(/1 cadastro/)
  })

  it('reflete env var PARTNER_ACCESS_CONFIG quando setada', async () => {
    mutableEnv.PARTNER_ACCESS_CONFIG = JSON.stringify({
      access: { enabled: true, fallbackMode: 'public' },
    })
    const r = await getAdminPartnerAccess()
    expect(r.config.access.fallbackMode).toBe('public')
  })
})

describe('getAdminUsers (inventário de pessoas)', () => {
  beforeEach(() => {
    listAllMock.mockReset()
    listAllMock.mockResolvedValue([])
  })

  it('retorna inventário vazio com nota quando não há developers', async () => {
    const r = await getAdminUsers()
    expect(r.users).toEqual([])
    expect(r.total).toBe(0)
    expect(r.note).toMatch(/Nenhum/)
  })

  it('mapeia User → row seguro (sem passwordHash) com displayName e flags derivadas', async () => {
    listAllMock.mockResolvedValueOnce([
      {
        id: 'uuid-1',
        uid: 42,
        username: 'alice.silva',
        email: 'alice@dasa.com.br',
        emailVerified: new Date('2026-01-02T00:00:00.000Z'),
        passwordHash: '$argon2id$secret-should-not-leak',
        firstName: 'Alice',
        lastName: 'Silva',
        roles: ['authenticated', 'administrator'],
        status: 'active',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-03T00:00:00.000Z'),
      },
    ])
    const r = await getAdminUsers()
    expect(r.total).toBe(1)
    const row = r.users[0]!
    expect(row).toMatchObject({
      uid: 42,
      id: 'uuid-1',
      username: 'alice.silva',
      email: 'alice@dasa.com.br',
      displayName: 'Alice Silva',
      firstName: 'Alice',
      lastName: 'Silva',
      roles: ['authenticated', 'administrator'],
      status: 'active',
      emailVerified: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
    })
    // Segurança: o hash da senha NUNCA pode vazar no payload do admin.
    expect('passwordHash' in row).toBe(false)
    expect(JSON.stringify(r)).not.toContain('secret-should-not-leak')
  })

  it('deriva displayName do username e depois do email; uid ausente → null; emailVerified=null → false', async () => {
    listAllMock.mockResolvedValueOnce([
      {
        id: 'uuid-2',
        username: 'bob',
        email: 'bob@dasa.com.br',
        emailVerified: null,
        passwordHash: 'x',
        firstName: null,
        lastName: null,
        roles: ['authenticated'],
        status: 'pending',
        createdAt: new Date('2026-02-01T00:00:00.000Z'),
        updatedAt: new Date('2026-02-01T00:00:00.000Z'),
      },
      {
        id: 'uuid-3',
        email: 'carol@dasa.com.br',
        emailVerified: null,
        passwordHash: 'x',
        firstName: null,
        lastName: null,
        roles: ['authenticated'],
        status: 'blocked',
        createdAt: new Date('2026-02-02T00:00:00.000Z'),
        updatedAt: new Date('2026-02-02T00:00:00.000Z'),
      },
    ])
    const r = await getAdminUsers()
    expect(r.users[0]).toMatchObject({ uid: null, displayName: 'bob', emailVerified: false, status: 'pending' })
    expect(r.users[1]).toMatchObject({ uid: null, displayName: 'carol', emailVerified: false, status: 'blocked' })
  })
})

describe('getAdminCatalogList (AD2)', () => {
  beforeEach(() => drupalJsonApiGetMock.mockReset())

  it.skip('retorna items com isPublished + hasSpec', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        {
          id: 'u1',
          type: 'node--apidoc',
          attributes: { title: 'A', status: true, path: { alias: '/a' } },
          relationships: { field_apidoc_spec: { data: { id: 'f1' } } },
        },
        {
          id: 'u2',
          type: 'node--apidoc',
          attributes: { title: 'B', status: false },
          relationships: {},
        },
      ],
    })

    const r = await getAdminCatalogList()
    expect(r.items).toHaveLength(2)
    expect(r.items[0]).toMatchObject({ isPublished: true, hasSpec: true, slug: 'a' })
    expect(r.items[1]).toMatchObject({ isPublished: false, hasSpec: false })
  })

  it('vazia quando Drupal retorna data ausente', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({})
    expect((await getAdminCatalogList()).items).toEqual([])
  })
})

describe('getAdminCatalogItem (AD4)', () => {
  beforeEach(() => drupalJsonApiGetMock.mockReset())

  it.skip('retorna item quando encontrado por nid', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        {
          id: 'u1',
          type: 'node--apidoc',
          attributes: {
            title: 'Token',
            status: true,
            drupal_internal__nid: 42,
            path: { alias: '/token-service' },
          },
        },
      ],
    })
    const item = await getAdminCatalogItem('42')
    expect(item?.id).toBe('u1')
    expect(item?.slug).toBe('token-service')
    expect(item?.isPublished).toBe(true)
    expect(drupalJsonApiGetMock).toHaveBeenCalledWith(
      'node/apidoc?filter[drupal_internal__nid]=42&page[limit]=1',
    )
  })

  it.skip('null quando não encontrado', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({ data: [] })
    expect(await getAdminCatalogItem('999')).toBeNull()
  })

  // SVC-03 fix (review 2026-06-16): Drupal type coercion robusta.
  it.skip('isPublished aceita status como string "1" (Drupal headless variant)', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        {
          id: 'u',
          type: 'node--apidoc',
          attributes: { title: 'X', status: '1', drupal_internal__nid: 1 },
        },
      ],
    })
    const item = await getAdminCatalogItem('1')
    expect(item?.isPublished).toBe(true)
  })

  it.skip('isPublished aceita status como number 1 (Drupal antigo)', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        {
          id: 'u',
          type: 'node--apidoc',
          attributes: { title: 'X', status: 1, drupal_internal__nid: 1 },
        },
      ],
    })
    const item = await getAdminCatalogItem('1')
    expect(item?.isPublished).toBe(true)
  })

  it.skip('isPublished aceita status como "0" / 0 (false)', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        {
          id: 'a',
          type: 'node--apidoc',
          attributes: { title: 'X', status: '0', drupal_internal__nid: 1 },
        },
      ],
    })
    const a = await getAdminCatalogItem('1')
    expect(a?.isPublished).toBe(false)

    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        {
          id: 'b',
          type: 'node--apidoc',
          attributes: { title: 'X', status: 0, drupal_internal__nid: 2 },
        },
      ],
    })
    const b = await getAdminCatalogItem('2')
    expect(b?.isPublished).toBe(false)
  })

  it.skip('isPublished null quando status absent/invalido', async () => {
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        {
          id: 'u',
          type: 'node--apidoc',
          attributes: { title: 'X', drupal_internal__nid: 1 },
        },
      ],
    })
    const item = await getAdminCatalogItem('1')
    expect(item?.isPublished).toBeNull()
  })
})

describe('getAdminOverview (AD1)', () => {
  beforeEach(() => {
    listApiProductsMock.mockReset()
    drupalJsonApiGetMock.mockReset()
    listContentForAdminMock.mockReset()
    listContentForAdminMock.mockResolvedValue([])
    __resetPartnerAccessConfigForTests()
  })

  it('contentTotal reflete o conteúdo Node-owned', async () => {
    listApiProductsMock.mockResolvedValueOnce({ apiProduct: [] })
    listContentForAdminMock.mockResolvedValueOnce([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    const r = await getAdminOverview()
    expect(r.metrics.contentTotal).toBe(3)
  })

  it('contentTotal cai para null quando o content store falha (fail-soft)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    listApiProductsMock.mockResolvedValueOnce({ apiProduct: [] })
    listContentForAdminMock.mockRejectedValueOnce(new Error('no table'))
    const r = await getAdminOverview()
    expect(r.metrics.contentTotal).toBeNull()
    warn.mockRestore()
  })

  it.skip('agrega métricas + lista de products + catalog admin', async () => {
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        { name: 'p1', attributes: [{ name: 'access', value: 'public' }] },
        { name: 'p2', attributes: [{ name: 'access', value: 'private' }] },
        { name: 'p3', attributes: [{ name: 'access', value: 'public' }] },
      ],
    })
    drupalJsonApiGetMock.mockResolvedValueOnce({
      data: [
        { id: 'u1', type: 'node--apidoc', attributes: { title: 'A', status: true } },
        { id: 'u2', type: 'node--apidoc', attributes: { title: 'B', status: false } },
      ],
    })

    const r = await getAdminOverview()
    expect(r.metrics).toEqual({
      apiDocsTotal: 2,
      productsTotal: 3,
      publicProductsTotal: 2,
      contentTotal: null,
      usersTotal: null,
    })
    expect(r.products).toHaveLength(3)
    expect(r.catalog).toHaveLength(2)
    expect(r.partnerAccess).toBeDefined()
    expect(r.partnerAccessNote).toMatch(/Q-ADMIN/)
  })

  it.skip('faz Apigee + Drupal em paralelo (Promise.all)', async () => {
    let apigeeTime = 0
    let drupalTime = 0
    const start = Date.now()
    listApiProductsMock.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20))
      apigeeTime = Date.now() - start
      return { apiProduct: [] }
    })
    drupalJsonApiGetMock.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20))
      drupalTime = Date.now() - start
      return { data: [] }
    })
    await getAdminOverview()
    expect(Math.max(apigeeTime, drupalTime)).toBeLessThan(40)
  })
})

describe('getAdminPlatformSync (Next-only migration cut)', () => {
  beforeEach(() => {
    listApiProductsMock.mockReset()
    apidocsMock.value = [
      {
        nid: 47,
        title: 'Vinc FHIR Delivery',
        slug: 'vinc-fhir-delivery',
        summary: 'Entrega de resultados FHIR.',
        body: '',
        apiProducts: ['resultados-product'],
        legacyAlias: '/vinc-fhir-delivery',
        isPublished: true,
        hasSpec: true,
      },
      {
        nid: 54,
        title: 'Draft API',
        slug: 'draft-api',
        summary: 'Rascunho sem product.',
        body: '',
        apiProducts: [],
        legacyAlias: '/draft-api',
        isPublished: false,
        hasSpec: false,
      },
    ]
  })

  afterEach(() => {
    apidocsMock.value = []
  })

  it('retorna payload read-only substituindo /api/react-portal/admin/platform-sync sem Drupal', async () => {
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        {
          name: 'resultados-product',
          attributes: [{ name: 'access', value: 'public' }],
        },
        {
          name: 'orphan-product',
          attributes: [{ name: 'access', value: 'public' }],
        },
      ],
    })

    const r = await getAdminPlatformSync()

    expect(r.sourceChain).toEqual(['apigee', 'next-bff', 'next-app'])
    expect(r.hub).toBe('next-bff')
    expect(r.reactReflection.adminRoute).toBe('/admin/platform-sync')
    expect(r.reactReflection.legacyRouteRetired).toBe('/api/react-portal/admin/platform-sync')
    expect(r.metrics.apiProducts).toBe(2)
    expect(r.metrics.openApiSpecs).toBe(1)
    expect(r.metrics.driftFindings).toBe(2)
    expect(r.registry.apis).toEqual([
      expect.objectContaining({
        slug: 'vinc-fhir-delivery',
        title: 'Vinc FHIR Delivery',
        products: ['resultados-product'],
        published: true,
      }),
      expect.objectContaining({
        slug: 'draft-api',
        products: [],
        published: false,
      }),
    ])
    expect(r.drift.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'product_without_documentation',
          severity: 'high',
          subject: 'orphan-product',
        }),
        expect.objectContaining({
          type: 'openapi_without_product',
          severity: 'medium',
          subject: 'draft-api',
        }),
      ]),
    )
    expect(r.audit.status).toBe('not_configured')
    expect(r.apigeeDiscovery.status).toBe('not_configured')
  })

  it('degrada Apigee indisponivel para inventario local sem 404/500', async () => {
    listApiProductsMock.mockRejectedValueOnce(new Error('Apigee 403'))

    const r = await getAdminPlatformSync()

    expect(r.metrics.apiProducts).toBe(0)
    expect(r.metrics.openApiSpecs).toBe(1)
    expect(r.drift.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'openapi_without_product',
          subject: 'draft-api',
        }),
      ]),
    )
  })
})

describe('runAdminPlatformSyncDiscovery (dry-run Node cut)', () => {
  beforeEach(() => {
    listApiProductsMock.mockReset()
    drupalJsonApiGetMock.mockReset()
    apidocsMock.value = [
      {
        nid: 47,
        title: 'Vinc FHIR Delivery',
        slug: 'vinc-fhir-delivery',
        summary: 'Entrega de resultados FHIR.',
        body: '',
        apiProducts: ['resultados-product'],
        legacyAlias: '/vinc-fhir-delivery',
        isPublished: true,
        hasSpec: true,
      },
      {
        nid: 54,
        title: 'Draft API',
        slug: 'draft-api',
        summary: 'Rascunho sem product.',
        body: '',
        apiProducts: [],
        legacyAlias: '/draft-api',
        isPublished: false,
        hasSpec: false,
      },
    ]
  })

  afterEach(() => {
    apidocsMock.value = []
  })

  it('gera snapshot dry-run sem chamar Drupal/React legacy nem mutar Apigee', async () => {
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        {
          name: 'resultados-product',
          attributes: [{ name: 'access', value: 'public' }],
        },
        {
          name: 'orphan-product',
          attributes: [{ name: 'access', value: 'public' }],
        },
      ],
    })

    const r = await runAdminPlatformSyncDiscovery({ dryRun: true })

    expect(r.mode).toBe('dry_run')
    expect(r.writable).toBe(false)
    expect(r.dryRun).toBe(true)
    expect(r.legacyRouteRetired).toBe('/api/react-portal/admin/platform-sync/discovery')
    expect(r.summary).toEqual(
      expect.objectContaining({
        apiProducts: 2,
        openApiSpecs: 1,
        driftFindings: 2,
        plannedActions: 2,
      }),
    )
    expect(r.plannedActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'review_product_documentation',
          target: 'orphan-product',
          dryRun: true,
        }),
        expect.objectContaining({
          action: 'review_openapi_product_link',
          target: 'draft-api',
          dryRun: true,
        }),
      ]),
    )
    expect(r.blockedMutations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'sync_drupal_state', reason: expect.stringMatching(/Drupal/i) }),
        expect.objectContaining({ action: 'reconcile_apigee_registry', reason: expect.stringMatching(/TDD/i) }),
      ]),
    )
    expect(drupalJsonApiGetMock).not.toHaveBeenCalled()
  })

  it('bloqueia dryRun=false ate existir job Node mutavel testado', async () => {
    await expect(runAdminPlatformSyncDiscovery({ dryRun: false })).rejects.toMatchObject({
      statusCode: 409,
    })
    expect(listApiProductsMock).not.toHaveBeenCalled()
  })
})

describe('admin catalog write + helpers (Fase 1)', () => {
  const publishableSpec = JSON.stringify({
    openapi: '3.0.0',
    info: { title: 'X', version: '1.0.0' },
    servers: [{ url: 'https://api-gateway-01-hml.dasa.com.br' }],
    security: [{ apiKey: [] }],
    'x-apigee-products': [{ name: 'pets-product' }],
    components: {
      securitySchemes: { apiKey: { type: 'apiKey', in: 'header', name: 'X-Key' } },
      schemas: { S: { type: 'object' } },
    },
    paths: {
      '/x': {
        get: {
          operationId: 'getX',
          summary: 'X',
          tags: ['x'],
          responses: { '200': { description: 'ok', content: { 'application/json': { schema: { type: 'object' } } } } },
        },
      },
    },
  })

  beforeEach(() => {
    __setApiDocsStoreForTests(new InMemoryApiDocStore())
  })
  afterEach(() => {
    __setApiDocsStoreForTests(null)
  })

  it('createAdminCatalogItem devolve item enriquecido', async () => {
    const item = await createAdminCatalogItem(
      {
        title: 'Pets API',
        slug: 'pets-api',
        body: '<p>Doc <strong>rica</strong></p>',
        categories: ['Resultados', 'Resultados'],
        imageUrl: ' https://img/x.png ',
        apiProducts: ['pets-product'],
        openapiSpec: publishableSpec,
        isPublished: true,
      },
      'admin',
    )
    expect(item.isPublished).toBe(true)
    expect(item.qualityGate.status).toBe('pass')
    expect(item.operationsCount).toBe(1)
    expect(item.bodyText).toBe('Doc rica')
    expect(item.specUrl).toBe(`/api/portal/catalog/${item.id}/spec`)
    expect(item.categories).toEqual(['Resultados'])
    expect(item.imageUrl).toBe('https://img/x.png')
    expect(item.specWarnings).toEqual([])
  })

  it('bloqueia publicação quando o quality gate falha (sem security/schemas)', async () => {
    await expect(
      createAdminCatalogItem(
        {
          title: 'Incompleta',
          slug: 'incompleta',
          openapiSpec: JSON.stringify({
            openapi: '3.0.0',
            servers: [{ url: 'https://api-gateway-01-hml.dasa.com.br' }],
            paths: { '/x': { get: { responses: { '200': { description: 'ok' } } } } },
          }),
          isPublished: true,
        },
        'admin',
      ),
    ).rejects.toMatchObject({ statusCode: 422 })
  })

  it('rascunho incompleto é permitido e gera specWarnings', async () => {
    const item = await createAdminCatalogItem({ title: 'Rascunho', slug: 'rascunho', isPublished: false }, 'admin')
    expect(item.isPublished).toBe(false)
    expect(item.specWarnings).toContain('API Doc sem OpenAPI/Swagger anexado.')
  })

  it('warning de referência DEV/PRD em HML + bodyText decodifica entidades', async () => {
    const item = await createAdminCatalogItem(
      {
        title: 'Com DEV',
        slug: 'com-dev',
        body: 'Caf&#233; &amp; ch&#xE1;',
        openapiSpec: JSON.stringify({
          openapi: '3.0.0',
          servers: [{ url: 'https://api-gateway-01-dev.dasa.com.br' }],
          paths: { '/x': { get: { responses: { '200': { description: 'ok' } } } } },
        }),
        isPublished: false,
      },
      'admin',
    )
    expect(item.specWarnings).toContain('Spec contem referencia DEV/PRD em ambiente HML.')
    expect(item.bodyText).toBe('Café & chá')
  })

  it('updateAdminCatalogItem incrementa versão', async () => {
    const created = await createAdminCatalogItem({ title: 'Rascunho', slug: 'rascunho', isPublished: false }, 'admin')
    const updated = await updateAdminCatalogItem(created.id, { summary: 'editado' }, 'admin')
    expect(updated.version).toBe(2)
    expect(updated.summary).toBe('editado')
  })

  it('qualityGateForNode reflete a completude da spec', () => {
    expect(qualityGateForNode({ openapiSpec: publishableSpec } as ApiDocRecord).failedRequired).toBe(0)
    expect(qualityGateForNode({ openapiSpec: null } as ApiDocRecord).failedRequired).toBeGreaterThan(0)
  })

  it('catalogCoverage mede produtos cobertos pelo catálogo', () => {
    const catalog = [{ apiProducts: ['p1'] }, { apiProducts: ['p1', 'pX'] }] as unknown as AdminCatalogItem[]
    const products = [{ id: 'p1' }, { id: 'p2' }] as unknown as Product[]
    const cov = catalogCoverage(catalog, products)
    expect(cov.totalProducts).toBe(2)
    expect(cov.coveredProducts).toBe(1)
    expect(cov.uncoveredProducts).toEqual(['p2'])
    expect(cov.coverageRatio).toBe(0.5)
  })
})

describe('overview: sections / contentTypes / enabledModules', () => {
  beforeEach(() => {
    listApiProductsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    __setApiDocsStoreForTests(new InMemoryApiDocStore())
  })
  afterEach(() => {
    __setApiDocsStoreForTests(null)
  })

  it('adminSections devolve 20 seções com ids únicos e categorias válidas', () => {
    const sections = adminSections()
    expect(sections).toHaveLength(20)
    const ids = sections.map((s) => s.id)
    expect(new Set(ids).size).toBe(20)
    expect(ids).toContain('admin-users')
    const categories = new Set(sections.map((s) => s.category))
    expect(categories).toEqual(new Set(['portal', 'auth', 'admin', 'backend']))
    // cada seção tem path não-vazio e weight numérico crescente único
    expect(sections.every((s) => s.path.length > 0)).toBe(true)
    const weights = sections.map((s) => s.weight)
    expect(new Set(weights).size).toBe(20)
  })

  it('agrupa por categoria (Portal/Auth/Admin/Backend)', () => {
    const byCat = (cat: string) => adminSections().filter((s) => s.category === cat).length
    expect(byCat('portal')).toBe(6)
    expect(byCat('auth')).toBe(5)
    expect(byCat('admin')).toBe(5)
    expect(byCat('backend')).toBe(4)
  })

  it('contentTypes é [] (recurso Drupal-only fora de escopo Node)', () => {
    expect(contentTypes()).toEqual([])
  })

  it('enabledModuleSummary descreve capacidades Node fixas (não instaláveis)', () => {
    const summary = enabledModuleSummary()
    expect(summary.source).toBe('node-bff')
    expect(summary.note).toMatch(/Drupal/)
    expect(summary.capabilities.length).toBeGreaterThan(0)
    expect(summary.capabilities).toContain('apigee-integration')
  })

  it('getAdminOverview inclui sections/contentTypes/enabledModules', async () => {
    listApiProductsMock.mockResolvedValueOnce({ apiProduct: [] })
    const overview = await getAdminOverview()
    expect(overview.sections).toHaveLength(20)
    expect(overview.contentTypes).toEqual([])
    expect(overview.enabledModules.source).toBe('node-bff')
  })
})
