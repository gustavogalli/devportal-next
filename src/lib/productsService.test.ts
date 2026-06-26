import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from './auth'

const { listApiProductsMock } = vi.hoisted(() => ({
  listApiProductsMock: vi.fn(),
}))

vi.mock('./apigee', () => ({
  listApiProducts: listApiProductsMock,
}))

import {
  isSelfServiceProduct,
  listSelfServiceProducts,
  loadAllProductIds,
  loadSelfServiceProductIds,
  mapApiProduct,
} from './productsService'
import { __resetPartnerAccessConfigForTests } from './partnerAccess'

const mutableEnv = process.env as Record<string, string | undefined>

const adminUser: CurrentUser = {
  id: 'admin',
  email: 'admin@dasa.com.br',
  roles: ['administrator'],
}
const partnerUser: CurrentUser = {
  id: 'cyrex_user',
  email: 'user@cyrextech.net',
  roles: [],
}

describe('mapApiProduct', () => {
  it('mapeia campos canônicos do shape Apigee', () => {
    const product = mapApiProduct({
      name: 'token-service-product',
      displayName: 'Token Service Product',
      description: 'OAuth2 token issuer.',
      approvalType: 'auto',
      attributes: [
        { name: 'access', value: 'public' },
        { name: 'environment', value: 'HML' },
        { name: 'owner', value: 'Squad Portal' },
        { name: 'updatedAt', value: '2026-06-10T12:00:00Z' },
        { name: 'apis', value: 'token-service, audit-service' },
        { name: 'policies', value: 'RateLimit, CORS' },
        { name: 'quotas', value: '10000/1month' },
      ],
      proxies: ['token-service'],
      quota: '10000',
      quotaInterval: '1',
      quotaTimeUnit: 'month',
    })

    expect(product).toEqual({
      id: 'token-service-product',
      label: 'Token Service Product',
      description: 'OAuth2 token issuer.',
      approvalType: 'auto',
      access: 'public',
      environment: 'HML',
      status: 'published',
      owner: 'Squad Portal',
      updatedAt: '2026-06-10T12:00:00Z',
      linkedApis: ['token-service', 'audit-service'],
      policies: ['RateLimit', 'CORS'],
      quotas: ['10000/1month'],
    })
  })

  it('fallback para defaults quando atributos ausentes', () => {
    const product = mapApiProduct({
      name: 'minimal-product',
      environments: ['prd'],
    })
    expect(product.label).toBe('minimal-product')
    expect(product.access).toBe('unclassified')
    expect(product.environment).toBe('prd')
    expect(product.status).toBe('published')
    expect(product.owner).toBe('Portal DASA')
    expect(product.linkedApis).toEqual([])
    expect(product.policies).toEqual([])
    expect(product.quotas).toEqual([])
  })

  it('deriva updatedAt de lastModifiedAt (ms string) quando atributo ausente', () => {
    const product = mapApiProduct({
      name: 'p1',
      lastModifiedAt: '1780433611036',
    })
    expect(product.updatedAt).toBe(new Date(1780433611036).toISOString())
  })

  it('lastModifiedAt malformado → updatedAt vazio', () => {
    const product = mapApiProduct({ name: 'p1', lastModifiedAt: 'NaN' })
    expect(product.updatedAt).toBe('')
  })

  it('quotas derivadas de quota/interval/timeUnit quando atributo quotas ausente', () => {
    const product = mapApiProduct({
      name: 'p1',
      quota: '5000',
      quotaInterval: '1',
      quotaTimeUnit: 'day',
    })
    expect(product.quotas).toEqual(['5000/1day'])
  })

  it('linkedApis cai em proxies[] quando atributo apis ausente', () => {
    const product = mapApiProduct({
      name: 'p1',
      proxies: ['proxy-a', 'proxy-b'],
    })
    expect(product.linkedApis).toEqual(['proxy-a', 'proxy-b'])
  })

  it('quotas vazia quando nem atributo quotas nem campo quota presentes (edge case)', () => {
    const product = mapApiProduct({ name: 'p1' })
    expect(product.quotas).toEqual([])
  })

  it('default environment label reflete apenas APIGEE_ENV=hml neste corte', () => {
    const originalApigeeEnv = process.env.APIGEE_ENV
    try {
      mutableEnv.APIGEE_ENV = 'hml'
      expect(mapApiProduct({ name: 'p1' }).environment).toBe('HML')
      mutableEnv.APIGEE_ENV = 'fora-de-hml'
      expect(mapApiProduct({ name: 'p1' }).environment).toBe('UNKNOWN')
      mutableEnv.APIGEE_ENV = 'outro'
      expect(mapApiProduct({ name: 'p1' }).environment).toBe('UNKNOWN')
      delete mutableEnv.APIGEE_ENV
      expect(mapApiProduct({ name: 'p1' }).environment).toBe('UNKNOWN')
    } finally {
      mutableEnv.APIGEE_ENV = originalApigeeEnv
    }
  })
})

describe('loadSelfServiceProductIds (Wave 5.2 — movido de profileService)', () => {
  beforeEach(() => listApiProductsMock.mockReset())

  it('retorna apenas IDs com atributo access=public', async () => {
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        { name: 'p1', attributes: [{ name: 'access', value: 'public' }] },
        { name: 'p2', attributes: [{ name: 'access', value: 'private' }] },
        { name: 'p3' },
      ],
    })
    expect(await loadSelfServiceProductIds()).toEqual(['p1'])
  })

  it('retorna [] quando apiProduct ausente', async () => {
    listApiProductsMock.mockResolvedValueOnce({})
    expect(await loadSelfServiceProductIds()).toEqual([])
  })
})

describe('loadAllProductIds (Fase 4 — support products)', () => {
  beforeEach(() => listApiProductsMock.mockReset())

  it('retorna TODOS os IDs (sem filtro self-service)', async () => {
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        { name: 'p1', attributes: [{ name: 'access', value: 'public' }] },
        { name: 'token-service-product', attributes: [{ name: 'access', value: 'private' }] },
        { name: 'oidc-idp-product' },
      ],
    })
    expect(await loadAllProductIds()).toEqual(['p1', 'token-service-product', 'oidc-idp-product'])
  })

  it('filtra nomes vazios e degrada para [] em erro do Apigee', async () => {
    listApiProductsMock.mockResolvedValueOnce({ apiProduct: [{ name: '' }, { name: 'p1' }] })
    expect(await loadAllProductIds()).toEqual(['p1'])
    listApiProductsMock.mockRejectedValueOnce(new Error('403'))
    expect(await loadAllProductIds()).toEqual([])
  })
})

describe('isSelfServiceProduct', () => {
  it('aceita só access="public"', () => {
    expect(isSelfServiceProduct({ access: 'public' } as never)).toBe(true)
    expect(isSelfServiceProduct({ access: 'unclassified' } as never)).toBe(false)
    expect(isSelfServiceProduct({ access: 'private' } as never)).toBe(false)
  })
})

describe('listSelfServiceProducts (Wave 2 — partner access filtering)', () => {
  beforeEach(() => {
    listApiProductsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  afterEach(() => {
    listApiProductsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('administrator bypassa filtro — vê todos products public', async () => {
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        { name: 'p1', attributes: [{ name: 'access', value: 'public' }] },
        { name: 'p2', attributes: [{ name: 'access', value: 'public' }] },
        { name: 'p3', attributes: [{ name: 'access', value: 'private' }] },
      ],
    })

    const r = await listSelfServiceProducts(adminUser)
    expect(r.items.map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(r.accessPolicy.bypass).toBe(true)
  })

  it('user sem rule + fallbackMode=deny → vê nada', async () => {
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        { name: 'p1', attributes: [{ name: 'access', value: 'public' }] },
      ],
    })

    const r = await listSelfServiceProducts(partnerUser)
    expect(r.items).toEqual([])
    expect(r.accessPolicy.bypass).toBe(false)
    expect(r.accessPolicy.allowedProducts).toEqual([])
    expect(r.accessPolicy.message).toMatch(/nenhuma API contratual/)
  })

  it('user com domain rule vê só os products listados', async () => {
    mutableEnv.PARTNER_ACCESS_CONFIG = JSON.stringify({
      access: { enabled: true, fallbackMode: 'deny' },
      domains: {
        'cyrextech.net': {
          label: 'Cyrex',
          group: 'cyrex',
          apiProducts: ['p1'],
          enabled: true,
        },
      },
    })
    listApiProductsMock.mockResolvedValueOnce({
      apiProduct: [
        { name: 'p1', attributes: [{ name: 'access', value: 'public' }] },
        { name: 'p2', attributes: [{ name: 'access', value: 'public' }] },
      ],
    })

    const r = await listSelfServiceProducts(partnerUser)
    expect(r.items.map((p) => p.id)).toEqual(['p1'])
    expect(r.accessPolicy.partnerLabel).toBe('Cyrex')
  })

  it('passa expand=true e count=200 para o cliente Apigee', async () => {
    listApiProductsMock.mockResolvedValueOnce({ apiProduct: [] })
    await listSelfServiceProducts(adminUser)
    expect(listApiProductsMock).toHaveBeenCalledWith({ expand: true, count: 200 })
  })

  it('lida com apiProduct ausente no response (lista vazia)', async () => {
    listApiProductsMock.mockResolvedValueOnce({})
    const r = await listSelfServiceProducts(adminUser)
    expect(r.items).toEqual([])
  })
})
