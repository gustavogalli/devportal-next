import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from './auth'

const {
  listDeveloperAppsMock,
  getDeveloperAppMock,
  getDeveloperMock,
  createDeveloperAppMock,
  updateDeveloperAppMock,
  deleteDeveloperAppMock,
  revokeDeveloperAppCredentialMock,
  deleteDeveloperAppCredentialMock,
  generateDeveloperAppCredentialMock,
  addApiProductsToDeveloperAppKeyMock,
} = vi.hoisted(() => ({
  listDeveloperAppsMock: vi.fn(),
  getDeveloperAppMock: vi.fn(),
  getDeveloperMock: vi.fn(),
  createDeveloperAppMock: vi.fn(),
  updateDeveloperAppMock: vi.fn(),
  deleteDeveloperAppMock: vi.fn(),
  revokeDeveloperAppCredentialMock: vi.fn(),
  deleteDeveloperAppCredentialMock: vi.fn(),
  generateDeveloperAppCredentialMock: vi.fn(),
  addApiProductsToDeveloperAppKeyMock: vi.fn(),
}))
vi.mock('./apigee', () => ({
  listDeveloperApps: listDeveloperAppsMock,
  getDeveloperApp: getDeveloperAppMock,
  getDeveloper: getDeveloperMock,
  createDeveloperApp: createDeveloperAppMock,
  updateDeveloperApp: updateDeveloperAppMock,
  deleteDeveloperApp: deleteDeveloperAppMock,
  revokeDeveloperAppCredential: revokeDeveloperAppCredentialMock,
  deleteDeveloperAppCredential: deleteDeveloperAppCredentialMock,
  generateDeveloperAppCredential: generateDeveloperAppCredentialMock,
  addApiProductsToDeveloperAppKey: addApiProductsToDeveloperAppKeyMock,
}))

const { loadSelfServiceProductIdsMock, loadAllProductIdsMock } = vi.hoisted(() => ({
  loadSelfServiceProductIdsMock: vi.fn(),
  loadAllProductIdsMock: vi.fn(),
}))
vi.mock('./productsService', () => ({
  loadSelfServiceProductIds: loadSelfServiceProductIdsMock,
  loadAllProductIds: loadAllProductIdsMock,
}))

import {
  AppsServiceError,
  createAppBodySchema,
  createAppForUser,
  createCredentialForUserApp,
  deleteAppForUser,
  deleteCredentialForUserApp,
  deriveAppMachineName,
  getAppForUser,
  hasCredential,
  listAppsForUser,
  listCredentialsForUserApp,
  mapDeveloperApp,
  preferredCredential,
  revokeCredentialForUserApp,
  updateAppForUser,
  withCredentialSupportProducts,
  type App,
  type AppCredential,
} from './appsService'
import { __resetPartnerAccessConfigForTests } from './partnerAccess'

const mutableEnv = process.env as Record<string, string | undefined>
const adminUser = {
  id: 'admin',
  email: 'admin@dasa.com.br',
  roles: ['administrator'],
}
const partnerUser = {
  id: 'partner',
  email: 'p@cyrextech.net',
  roles: ['authenticated'],
}

const user: CurrentUser = {
  id: 'dev1',
  email: 'dev1@cyrextech.net',
  roles: [],
}

describe('mapDeveloperApp', () => {
  it('mapeia campos canônicos + esconde consumerSecret', () => {
    const app = mapDeveloperApp({
      appId: 'app-uuid',
      name: 'my-app',
      displayName: 'My App',
      status: 'approved',
      callbackUrl: 'https://callback.test/oauth',
      createdAt: '1780000000000',
      lastModifiedAt: '1780500000000',
      credentials: [
        {
          consumerKey: 'k1',
          consumerSecret: 's1',
          status: 'approved',
          expiresAt: '-1',
          apiProducts: [
            { apiproduct: 'token-service-product', status: 'approved' },
            { apiproduct: 'resultados-product' },
          ],
        },
      ],
    })

    expect(app.id).toBe('app-uuid')
    expect(app.name).toBe('My App')
    expect(app.status).toBe('approved')
    expect(app.callbackUrl).toBe('https://callback.test/oauth')
    expect(app.createdAt).toBe(new Date(1780000000000).toISOString())
    expect(app.lastModifiedAt).toBe(new Date(1780500000000).toISOString())
    expect(app.credentials).toHaveLength(1)
    const c = app.credentials[0]!
    expect(c.consumerKey).toBe('k1')
    expect(c.consumerSecretAvailable).toBe(true)
    // CRÍTICO: consumerSecret não está no shape.
    expect(c).not.toHaveProperty('consumerSecret')
    expect(c.expiresAt).toBeNull() // -1 → never (null)
    expect(c.apiProducts).toEqual(['token-service-product', 'resultados-product'])
  })

  it('fallback para name quando displayName ausente; id cai em name', () => {
    const app = mapDeveloperApp({ name: 'minimal' })
    expect(app.id).toBe('minimal')
    expect(app.name).toBe('minimal')
    expect(app.status).toBe('unknown')
    expect(app.credentials).toEqual([])
  })

  it('credential sem secret marca consumerSecretAvailable=false', () => {
    const app = mapDeveloperApp({
      name: 'a',
      credentials: [{ consumerKey: 'k', consumerSecret: '' }],
    })
    expect(app.credentials[0]?.consumerSecretAvailable).toBe(false)
  })

  it('expiresAt válido (ms) é convertido para Unix segundos (CRED-MAP-SHAPE)', () => {
    const app = mapDeveloperApp({
      name: 'a',
      credentials: [{ consumerKey: 'k', expiresAt: '1800000000000' }],
    })
    // ms → segundos (paridade com o contrato do portal: inteiro de segundos).
    expect(app.credentials[0]?.expiresAt).toBe(1_800_000_000)
  })

  it('expiresAt "0" tratado como never (null; paridade com sentinel -1)', () => {
    const app = mapDeveloperApp({
      name: 'a',
      credentials: [{ consumerKey: 'k', expiresAt: '0' }],
    })
    expect(app.credentials[0]?.expiresAt).toBeNull()
  })

  it('expiresAt malformado retorna null', () => {
    const app = mapDeveloperApp({
      name: 'a',
      credentials: [{ consumerKey: 'k', expiresAt: 'not-a-number' }],
    })
    expect(app.credentials[0]?.expiresAt).toBeNull()
  })

  it('expiresAt sub-segundo (ms < 1000) → null (nunca emite o ambíguo 0)', () => {
    const app = mapDeveloperApp({
      name: 'a',
      credentials: [{ consumerKey: 'k', expiresAt: '999' }],
    })
    expect(app.credentials[0]?.expiresAt).toBeNull()
  })
})

describe('listAppsForUser', () => {
  beforeEach(() => listDeveloperAppsMock.mockReset())
  afterEach(() => listDeveloperAppsMock.mockReset())

  it('passa user.email + expand:true e devolve {items}', async () => {
    listDeveloperAppsMock.mockResolvedValueOnce({
      app: [{ name: 'a1' }, { name: 'a2' }],
    })

    const r = await listAppsForUser(user)
    expect(listDeveloperAppsMock).toHaveBeenCalledWith('dev1@cyrextech.net', {
      expand: true,
    })
    expect(r.items.map((a) => a.name)).toEqual(['a1', 'a2'])
  })

  it('lida com app ausente (lista vazia)', async () => {
    listDeveloperAppsMock.mockResolvedValueOnce({})
    const r = await listAppsForUser(user)
    expect(r.items).toEqual([])
  })

  it('filtra apps sem appId nem name (review H-4 — evita key="" em React)', async () => {
    listDeveloperAppsMock.mockResolvedValueOnce({
      app: [
        { name: 'good-app' },
        {}, // nem appId nem name
        { appId: 'uuid-1', name: '' },
        { appId: '', name: '' }, // ambos vazios — descartar
      ],
    })
    const r = await listAppsForUser(user)
    expect(r.items.map((a) => a.id)).toEqual(['good-app', 'uuid-1'])
  })
})

describe('getAppForUser (Wave 6)', () => {
  beforeEach(() => getDeveloperAppMock.mockReset())

  it('chama getDeveloperApp com email do user + appName', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({
      appId: 'uuid',
      name: 'my-app',
      status: 'approved',
      credentials: [{ consumerKey: 'k1', consumerSecret: 's1' }],
    })
    const app = await getAppForUser(user, 'my-app')
    expect(getDeveloperAppMock).toHaveBeenCalledWith('dev1@cyrextech.net', 'my-app')
    expect(app.id).toBe('uuid')
    expect(app.credentials[0]?.consumerSecretAvailable).toBe(true)
  })
})

describe('listCredentialsForUserApp (Wave 6)', () => {
  beforeEach(() => getDeveloperAppMock.mockReset())

  it('extrai credentials do app', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({
      name: 'a',
      credentials: [
        { consumerKey: 'k1', consumerSecret: 's1', status: 'approved' },
        { consumerKey: 'k2', consumerSecret: '', status: 'revoked' },
      ],
    })
    const { items } = await listCredentialsForUserApp(user, 'a')
    expect(items).toHaveLength(2)
    expect(items[0]?.consumerKey).toBe('k1')
    expect(items[1]?.consumerSecretAvailable).toBe(false)
  })
})

describe('Zod createAppBodySchema (DRR-012 HTTPS guard)', () => {
  it('aceita HTTPS válido', () => {
    expect(
      createAppBodySchema.safeParse({
        name: 'my-app',
        callbackUrl: 'https://example.com/cb',
        apiProducts: ['p1'],
      }).success,
    ).toBe(true)
  })

  it('aceita http://localhost (dev convenience)', () => {
    expect(
      createAppBodySchema.safeParse({
        name: 'my-app',
        callbackUrl: 'http://localhost:3000/cb',
        apiProducts: ['p1'],
      }).success,
    ).toBe(true)
    expect(
      createAppBodySchema.safeParse({
        name: 'my-app',
        callbackUrl: 'http://127.0.0.1/cb',
        apiProducts: ['p1'],
      }).success,
    ).toBe(true)
  })

  it('REJEITA http://example.com (DRR-012 violation)', () => {
    const r = createAppBodySchema.safeParse({
      name: 'my-app',
      callbackUrl: 'http://example.com/cb',
      apiProducts: ['p1'],
    })
    expect(r.success).toBe(false)
  })

  it('rejeita URL malformada', () => {
    expect(
      createAppBodySchema.safeParse({
        name: 'a',
        callbackUrl: 'not-a-url',
        apiProducts: ['p1'],
      }).success,
    ).toBe(false)
  })

  it('rejeita apiProducts vazio', () => {
    expect(
      createAppBodySchema.safeParse({
        name: 'a',
        callbackUrl: 'https://x.com',
        apiProducts: [],
      }).success,
    ).toBe(false)
  })

  it('rejeita name com caracteres especiais', () => {
    expect(
      createAppBodySchema.safeParse({
        name: 'evil<script>',
        callbackUrl: 'https://x.com',
        apiProducts: ['p1'],
      }).success,
    ).toBe(false)
  })

  it('rejeita name com ESPAÇO (Wave 7.1.1 fix B.1)', () => {
    expect(
      createAppBodySchema.safeParse({
        name: 'my app',
        callbackUrl: 'https://x.com',
        apiProducts: ['p1'],
      }).success,
    ).toBe(false)
  })

  it('aceita IPv6 [::1] e 0.0.0.0 (Wave 7.1.1 fix B.2)', () => {
    for (const cb of [
      'http://[::1]:3000/cb',
      'http://0.0.0.0:8080/cb',
      'http://localhost/cb',
      'http://127.0.0.1/cb',
    ]) {
      expect(
        createAppBodySchema.safeParse({
          name: 'a',
          callbackUrl: cb,
          apiProducts: ['p1'],
        }).success,
      ).toBe(true)
    }
  })

  it('REJEITA campo extra (Wave 7.1.1 fix F.2 — .strict())', () => {
    const r = createAppBodySchema.safeParse({
      name: 'a',
      callbackUrl: 'https://x.com',
      apiProducts: ['p1'],
      evilField: '<script>',
    })
    expect(r.success).toBe(false)
  })
})

describe('AppsServiceError com cause (Wave 7.1.1 fix D.1)', () => {
  it('preserva Error.cause quando passado', () => {
    const original = new Error('original boom')
    const wrapped = new AppsServiceError('wrapper', 500, undefined, original)
    expect(wrapped.cause).toBe(original)
    expect(wrapped.message).toBe('wrapper')
    expect(wrapped.statusCode).toBe(500)
  })

  it('sem cause não polui o objeto', () => {
    const err = new AppsServiceError('msg', 400)
    expect(err.cause).toBeUndefined()
  })
})

describe('createAppForUser (Wave 7.1 — DRR-010 + DRR-011 + DRR-012)', () => {
  beforeEach(() => {
    getDeveloperMock.mockReset()
    createDeveloperAppMock.mockReset()
    loadSelfServiceProductIdsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })
  afterEach(() => {
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('admin cria app — DRR-010 OK + DRR-011 bypass + machineName derivado + DisplayName', async () => {
    getDeveloperMock.mockResolvedValueOnce({ email: 'admin@dasa.com.br' })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1'])
    createDeveloperAppMock.mockResolvedValueOnce({
      appId: 'uuid',
      name: 'my-app',
      status: 'approved',
      credentials: [],
    })
    const created = await createAppForUser(adminUser, {
      name: 'my-app',
      callbackUrl: 'https://x.com/cb',
      apiProducts: ['p1'],
    })
    expect(created.id).toBe('uuid')
    expect(getDeveloperMock).toHaveBeenCalledWith('admin@dasa.com.br')
    // APPS-CREATE-MACHINENAME-DERIVE: `name` é o machineName derivado; o nome
    // original vai como atributo `DisplayName`.
    expect(createDeveloperAppMock).toHaveBeenCalledWith('admin@dasa.com.br', {
      name: 'my-app',
      callbackUrl: 'https://x.com/cb',
      apiProducts: ['p1'],
      attributes: [{ name: 'DisplayName', value: 'my-app' }],
    })
  })

  it('deriva machineName de um displayName com maiúsculas/símbolos e preserva o original', async () => {
    getDeveloperMock.mockResolvedValueOnce({ email: 'admin@dasa.com.br' })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1'])
    createDeveloperAppMock.mockResolvedValueOnce({ appId: 'uuid', name: 'minha-app-v2' })
    await createAppForUser(adminUser, {
      name: 'Minha_App.v2',
      callbackUrl: 'https://x.com/cb',
      apiProducts: ['p1'],
    })
    expect(createDeveloperAppMock).toHaveBeenCalledWith('admin@dasa.com.br', {
      name: 'minha-app-v2',
      callbackUrl: 'https://x.com/cb',
      apiProducts: ['p1'],
      attributes: [{ name: 'DisplayName', value: 'Minha_App.v2' }],
    })
  })

  it('422 quando o nome não gera um machineName válido (só símbolos)', async () => {
    getDeveloperMock.mockResolvedValueOnce({ email: 'admin@dasa.com.br' })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1'])
    await expect(
      createAppForUser(adminUser, {
        name: '...',
        callbackUrl: 'https://x.com/cb',
        apiProducts: ['p1'],
      }),
    ).rejects.toMatchObject({ statusCode: 422 })
    expect(createDeveloperAppMock).not.toHaveBeenCalled()
  })

  it('DRR-010: developer não registrado → 409 AppsServiceError', async () => {
    const err404 = Object.assign(new Error('not found'), { response: { status: 404 } })
    getDeveloperMock.mockRejectedValueOnce(err404)
    await expect(
      createAppForUser(adminUser, {
        name: 'a',
        callbackUrl: 'https://x.com',
        apiProducts: ['p1'],
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('Complete o cadastro'),
    })
    expect(createDeveloperAppMock).not.toHaveBeenCalled()
  })

  it('DRR-011: partner tenta usar product que não tem acesso → 403', async () => {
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
    getDeveloperMock.mockResolvedValueOnce({ email: 'p@cyrextech.net' })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1', 'p2'])
    await expect(
      createAppForUser(partnerUser, {
        name: 'a',
        callbackUrl: 'https://x.com',
        apiProducts: ['p2'], // não autorizado
      }),
    ).rejects.toBeInstanceOf(AppsServiceError)
    expect(createDeveloperAppMock).not.toHaveBeenCalled()
  })
})

describe('updateAppForUser (Wave 7.1)', () => {
  beforeEach(() => {
    getDeveloperAppMock.mockReset()
    updateDeveloperAppMock.mockReset()
    loadSelfServiceProductIdsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
    // Default: app atual com um DisplayName preexistente (preservação de atributos).
    getDeveloperAppMock.mockResolvedValue({
      appId: 'uuid',
      name: 'my-app',
      attributes: [{ name: 'DisplayName', value: 'Antigo' }],
      credentials: [],
    })
  })

  it('admin atualiza qualquer campo sem validar products', async () => {
    updateDeveloperAppMock.mockResolvedValueOnce({
      appId: 'uuid',
      name: 'my-app',
      status: 'approved',
      callbackUrl: 'https://new.com',
      credentials: [],
    })
    const r = await updateAppForUser(adminUser, 'my-app', {
      callbackUrl: 'https://new.com',
    })
    expect(r.callbackUrl).toBe('https://new.com')
    expect(loadSelfServiceProductIdsMock).not.toHaveBeenCalled() // sem apiProducts → sem check
  })

  it('valida apiProducts quando passados', async () => {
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
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1', 'p2'])
    await expect(
      updateAppForUser(partnerUser, 'a', { apiProducts: ['p2'] }),
    ).rejects.toBeInstanceOf(AppsServiceError)
    expect(updateDeveloperAppMock).not.toHaveBeenCalled()
  })

  // APP-EDIT-DISPLAYNAME — editar o nome altera o rótulo de exibição (atributo
  // `DisplayName`), nunca a identidade do app no Apigee (o path, imutável).
  // Espelha o round-trip do create; sem isso, `mapDeveloperApp` (que lê o
  // atributo) nem refletiria o nome editado.
  it('editar o nome envia o atributo DisplayName, nao renomeia a identidade', async () => {
    updateDeveloperAppMock.mockResolvedValueOnce({
      appId: 'uuid',
      name: 'my-app',
      status: 'approved',
      callbackUrl: 'https://app.dasa.com.br/cb',
      attributes: [{ name: 'DisplayName', value: 'Novo-Nome' }],
      credentials: [],
    })
    const r = await updateAppForUser(adminUser, 'my-app', { name: 'Novo-Nome' })
    const body = updateDeveloperAppMock.mock.calls[0]![2]
    expect(body.name).toBeUndefined() // identidade NÃO é renomeada
    expect(body.attributes).toEqual([{ name: 'DisplayName', value: 'Novo-Nome' }])
    expect(r.name).toBe('Novo-Nome') // nome de exibição volta do atributo
  })

  it('faz trim defensivo do nome ao montar o DisplayName', async () => {
    updateDeveloperAppMock.mockResolvedValueOnce({
      appId: 'uuid',
      name: 'my-app',
      credentials: [],
    })
    await updateAppForUser(adminUser, 'my-app', { name: '  Trimmed  ' })
    const body = updateDeveloperAppMock.mock.calls[0]![2]
    expect(body.attributes).toEqual([{ name: 'DisplayName', value: 'Trimmed' }])
  })

  // Cenário do bug APP-EDIT-DISPLAYNAME-LOSS: o update do Apigee substitui a
  // lista de atributos pela enviada — editar SÓ o callback não pode apagar o
  // DisplayName. O service carrega os atributos atuais e os reenvia.
  it('editar so o callback preserva o DisplayName existente (nao apaga)', async () => {
    getDeveloperAppMock.mockReset()
    getDeveloperAppMock.mockResolvedValueOnce({
      appId: 'uuid',
      name: 'my-app',
      attributes: [{ name: 'DisplayName', value: 'Nome Preservado' }],
      credentials: [],
    })
    updateDeveloperAppMock.mockResolvedValueOnce({
      appId: 'uuid',
      name: 'my-app',
      callbackUrl: 'https://new.dasa.com.br/cb',
      attributes: [{ name: 'DisplayName', value: 'Nome Preservado' }],
      credentials: [],
    })
    const r = await updateAppForUser(adminUser, 'my-app', {
      callbackUrl: 'https://new.dasa.com.br/cb',
    })
    const body = updateDeveloperAppMock.mock.calls[0]![2]
    expect(body.attributes).toEqual([{ name: 'DisplayName', value: 'Nome Preservado' }])
    expect(body.callbackUrl).toBe('https://new.dasa.com.br/cb')
    expect(r.name).toBe('Nome Preservado') // nome de exibição intacto
  })

  it('preserva outros atributos ao trocar o DisplayName', async () => {
    getDeveloperAppMock.mockReset()
    getDeveloperAppMock.mockResolvedValueOnce({
      appId: 'uuid',
      name: 'my-app',
      attributes: [
        { name: 'Notes', value: 'mantem' },
        { name: 'DisplayName', value: 'Antigo' },
      ],
      credentials: [],
    })
    updateDeveloperAppMock.mockResolvedValueOnce({ appId: 'uuid', name: 'my-app', credentials: [] })
    await updateAppForUser(adminUser, 'my-app', { name: 'Novo-Nome' })
    const body = updateDeveloperAppMock.mock.calls[0]![2]
    expect(body.attributes).toEqual([
      { name: 'Notes', value: 'mantem' },
      { name: 'DisplayName', value: 'Novo-Nome' },
    ])
  })
})

describe('deleteAppForUser (Wave 7.1)', () => {
  beforeEach(() => deleteDeveloperAppMock.mockReset())

  it('chama Apigee DELETE com email + appName', async () => {
    deleteDeveloperAppMock.mockResolvedValueOnce(undefined)
    await deleteAppForUser(adminUser, 'my-app')
    expect(deleteDeveloperAppMock).toHaveBeenCalledWith('admin@dasa.com.br', 'my-app')
  })
})

describe('revokeCredentialForUserApp (Wave 7.2 + Fase 4 ownership guard)', () => {
  beforeEach(() => {
    revokeDeveloperAppCredentialMock.mockReset()
    getDeveloperAppMock.mockReset()
  })

  it('carrega o app, confirma posse da key e mapeia o retorno', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({
      name: 'my-app',
      credentials: [{ consumerKey: 'k1', consumerSecret: 's1' }],
    })
    revokeDeveloperAppCredentialMock.mockResolvedValueOnce({
      consumerKey: 'k1',
      consumerSecret: 's1',
      status: 'revoked',
      expiresAt: '-1',
      apiProducts: [{ apiproduct: 'p1', status: 'approved' }],
    })

    const cred = await revokeCredentialForUserApp(adminUser, 'my-app', 'k1')

    expect(getDeveloperAppMock).toHaveBeenCalledWith('admin@dasa.com.br', 'my-app')
    expect(revokeDeveloperAppCredentialMock).toHaveBeenCalledWith(
      'admin@dasa.com.br',
      'my-app',
      'k1',
    )
    expect(cred.status).toBe('revoked')
    expect(cred.consumerSecretAvailable).toBe(true) // secret existe mas NÃO serializa raw
    expect(cred).not.toHaveProperty('consumerSecret')
    expect(cred.apiProducts).toEqual(['p1'])
  })

  it('404 AppsServiceError quando a key não pertence ao app (ownership/early-404)', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({
      name: 'my-app',
      credentials: [{ consumerKey: 'k1' }],
    })
    await expect(
      revokeCredentialForUserApp(adminUser, 'my-app', 'ghost'),
    ).rejects.toMatchObject({ statusCode: 404 })
    expect(revokeDeveloperAppCredentialMock).not.toHaveBeenCalled()
  })
})

describe('deleteCredentialForUserApp (Wave 7.2 + Fase 4 ownership guard)', () => {
  beforeEach(() => {
    deleteDeveloperAppCredentialMock.mockReset()
    getDeveloperAppMock.mockReset()
  })

  it('carrega o app, confirma posse e chama Apigee DELETE', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({
      name: 'my-app',
      credentials: [{ consumerKey: 'k1' }],
    })
    deleteDeveloperAppCredentialMock.mockResolvedValueOnce(undefined)
    await deleteCredentialForUserApp(adminUser, 'my-app', 'k1')
    expect(getDeveloperAppMock).toHaveBeenCalledWith('admin@dasa.com.br', 'my-app')
    expect(deleteDeveloperAppCredentialMock).toHaveBeenCalledWith(
      'admin@dasa.com.br',
      'my-app',
      'k1',
    )
  })

  it('404 AppsServiceError quando a key não pertence ao app', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({
      name: 'my-app',
      credentials: [{ consumerKey: 'k1' }],
    })
    await expect(
      deleteCredentialForUserApp(adminUser, 'my-app', 'ghost'),
    ).rejects.toMatchObject({ statusCode: 404 })
    expect(deleteDeveloperAppCredentialMock).not.toHaveBeenCalled()
  })
})

// --- Fase 4 — createCredential (gap nº1) ---

function cred(overrides: Partial<AppCredential> = {}): AppCredential {
  return {
    consumerKey: 'k',
    consumerSecretAvailable: true,
    status: 'approved',
    issuedAt: '',
    expiresAt: null,
    apiProducts: ['p1'],
    ...overrides,
  }
}

function appWith(credentials: AppCredential[]): App {
  return {
    id: 'app-1',
    name: 'My App',
    status: 'approved',
    callbackUrl: '',
    createdAt: '',
    lastModifiedAt: '',
    credentials,
  }
}

describe('preferredCredential (Fase 4 — CRED-PREFERRED-SELECT)', () => {
  it('sem credenciais → null', () => {
    expect(preferredCredential(appWith([]))).toBeNull()
  })

  it('escolhe a approved mais recente por issuedAt', () => {
    const older = cred({ consumerKey: 'old', issuedAt: '2024-01-01T00:00:00.000Z', apiProducts: ['a'] })
    const newer = cred({ consumerKey: 'new', issuedAt: '2025-01-01T00:00:00.000Z', apiProducts: ['b'] })
    const picked = preferredCredential(appWith([older, newer]))
    expect(picked?.consumerKey).toBe('new')
    expect(picked?.apiProducts).toEqual(['b'])
  })

  it('ignora não-approved quando há approved', () => {
    const revoked = cred({ consumerKey: 'rev', status: 'revoked', issuedAt: '2025-06-01T00:00:00.000Z' })
    const approved = cred({ consumerKey: 'app', status: 'approved', issuedAt: '2024-01-01T00:00:00.000Z' })
    expect(preferredCredential(appWith([revoked, approved]))?.consumerKey).toBe('app')
  })

  it('case-insensitive no status (APPROVED)', () => {
    const c = cred({ consumerKey: 'up', status: 'APPROVED' })
    expect(preferredCredential(appWith([c]))?.consumerKey).toBe('up')
  })

  it('sem approved → cai na mais recente independente de status', () => {
    const a = cred({ consumerKey: 'a', status: 'revoked', issuedAt: '2024-01-01T00:00:00.000Z' })
    const b = cred({ consumerKey: 'b', status: 'pending', issuedAt: '2025-01-01T00:00:00.000Z' })
    expect(preferredCredential(appWith([a, b]))?.consumerKey).toBe('b')
  })

  it('approved com issuedAt válido vence approved sem issuedAt (vazio vai pro fim, determinístico)', () => {
    const dated = cred({ consumerKey: 'dated', status: 'approved', issuedAt: '2025-01-01T00:00:00.000Z' })
    const undated = cred({ consumerKey: 'undated', status: 'approved', issuedAt: '' })
    // Resultado idêntico independente da ordem de entrada (sort estável).
    expect(preferredCredential(appWith([undated, dated]))?.consumerKey).toBe('dated')
    expect(preferredCredential(appWith([dated, undated]))?.consumerKey).toBe('dated')
  })
})

describe('withCredentialSupportProducts (Fase 4 — APPS-CREATE-SUPPORT-PRODUCTS)', () => {
  it('anexa support products que existem na org', () => {
    const r = withCredentialSupportProducts(
      ['p1'],
      ['p1', 'token-service-product', 'oidc-idp-product'],
    )
    expect(r).toEqual(['p1', 'token-service-product', 'oidc-idp-product'])
  })

  it('NÃO anexa support product ausente na org', () => {
    const r = withCredentialSupportProducts(['p1'], ['p1', 'token-service-product'])
    expect(r).toEqual(['p1', 'token-service-product'])
    expect(r).not.toContain('oidc-idp-product')
  })

  it('não duplica support product já presente', () => {
    const r = withCredentialSupportProducts(
      ['token-service-product', 'p1'],
      ['p1', 'token-service-product', 'oidc-idp-product'],
    )
    expect(r.filter((p) => p === 'token-service-product')).toHaveLength(1)
  })

  it('normaliza pedidos: únicos + sem vazios', () => {
    const r = withCredentialSupportProducts(['p1', 'p1', '', 'p2'], [])
    expect(r).toEqual(['p1', 'p2'])
  })
})

describe('deriveAppMachineName (Fase 4 — APPS-CREATE-MACHINENAME-DERIVE)', () => {
  it('normaliza: trim + lowercase + não-alfanum vira hífen + tira hífens das pontas', () => {
    expect(deriveAppMachineName('  Minha App.v2!! ')).toBe('minha-app-v2')
  })

  it('colapsa runs de separadores num único hífen', () => {
    expect(deriveAppMachineName('a___b...c')).toBe('a-b-c')
  })

  it('acentos viram separador (não são [a-z0-9])', () => {
    expect(deriveAppMachineName('já-NÃO')).toBe('j-n-o')
  })

  it('string só de símbolos → vazio', () => {
    expect(deriveAppMachineName('...')).toBe('')
    expect(deriveAppMachineName('   ')).toBe('')
  })

  it('limita a 128 chars', () => {
    const long = 'a'.repeat(200)
    expect(deriveAppMachineName(long)).toHaveLength(128)
  })
})

describe('hasCredential (Fase 4 — CRED-HAS-CHECK)', () => {
  it('true quando a consumerKey existe no app', () => {
    const app = appWith([cred({ consumerKey: 'k1' }), cred({ consumerKey: 'k2' })])
    expect(hasCredential(app, 'k2')).toBe(true)
  })

  it('false quando a consumerKey não existe', () => {
    const app = appWith([cred({ consumerKey: 'k1' })])
    expect(hasCredential(app, 'ghost')).toBe(false)
  })

  it('false em app sem credenciais', () => {
    expect(hasCredential(appWith([]), 'k1')).toBe(false)
  })
})

describe('createCredentialForUserApp (Fase 4 — CRED-CREATE)', () => {
  beforeEach(() => {
    getDeveloperAppMock.mockReset()
    generateDeveloperAppCredentialMock.mockReset()
    addApiProductsToDeveloperAppKeyMock.mockReset()
    deleteDeveloperAppCredentialMock.mockReset()
    loadSelfServiceProductIdsMock.mockReset()
    loadAllProductIdsMock.mockReset()
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })
  afterEach(() => {
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('happy path (admin/bypass): herda produtos + support + TTL 90d; recarrega o app', async () => {
    getDeveloperAppMock
      .mockResolvedValueOnce({
        appId: 'app-1',
        name: 'my-app',
        status: 'approved',
        credentials: [
          {
            consumerKey: 'k1',
            consumerSecret: 's1',
            status: 'approved',
            issuedAt: '1780000000000',
            apiProducts: [{ apiproduct: 'p1', status: 'approved' }],
          },
        ],
      })
      .mockResolvedValueOnce({
        appId: 'app-1',
        name: 'my-app',
        status: 'approved',
        credentials: [
          { consumerKey: 'k1', consumerSecret: 's1', status: 'approved' },
          { consumerKey: 'k2', consumerSecret: 's2', status: 'approved' },
        ],
      })
    loadSelfServiceProductIdsMock.mockResolvedValue(['p1'])
    loadAllProductIdsMock.mockResolvedValueOnce([
      'p1',
      'token-service-product',
      'oidc-idp-product',
    ])
    generateDeveloperAppCredentialMock.mockResolvedValueOnce({ consumerKey: 'k2' })
    addApiProductsToDeveloperAppKeyMock.mockResolvedValueOnce({ consumerKey: 'k2' })

    const result = await createCredentialForUserApp(adminUser, 'my-app')

    // 1º passo: cria a key com consumerKey/secret gerados pelo cliente (sem TTL).
    expect(generateDeveloperAppCredentialMock).toHaveBeenCalledWith(
      'admin@dasa.com.br',
      'my-app',
      expect.objectContaining({
        consumerKey: expect.any(String),
        consumerSecret: expect.any(String),
      }),
    )
    // 2º passo: vincula os produtos na MESMA consumerKey gerada.
    const usedKey = generateDeveloperAppCredentialMock.mock.calls[0]?.[2]?.consumerKey as string
    expect(addApiProductsToDeveloperAppKeyMock).toHaveBeenCalledWith(
      'admin@dasa.com.br',
      'my-app',
      usedKey,
      ['p1', 'token-service-product', 'oidc-idp-product'],
    )
    // App inteiro recarregado (load + reload = 2 chamadas).
    expect(getDeveloperAppMock).toHaveBeenCalledTimes(2)
    expect(result.credentials).toHaveLength(2)
    // CRÍTICO: secret nunca serializa raw.
    expect(result.credentials[1]).not.toHaveProperty('consumerSecret')
  })

  it('rollback: se vincular produtos (2º passo) falha, deleta a credencial órfã e propaga', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({
      appId: 'app-1',
      name: 'my-app',
      status: 'approved',
      credentials: [
        {
          consumerKey: 'k1',
          consumerSecret: 's1',
          status: 'approved',
          issuedAt: '1780000000000',
          apiProducts: [{ apiproduct: 'p1', status: 'approved' }],
        },
      ],
    })
    loadSelfServiceProductIdsMock.mockResolvedValue(['p1'])
    loadAllProductIdsMock.mockResolvedValueOnce(['p1', 'token-service-product'])
    generateDeveloperAppCredentialMock.mockResolvedValueOnce({ consumerKey: 'k2' })
    addApiProductsToDeveloperAppKeyMock.mockRejectedValueOnce(new Error('apigee 503'))
    deleteDeveloperAppCredentialMock.mockResolvedValueOnce(undefined)

    await expect(createCredentialForUserApp(adminUser, 'my-app')).rejects.toThrow(/503/)

    // A credencial recém-criada (consumerKey gerado) é removida no rollback.
    const usedKey = generateDeveloperAppCredentialMock.mock.calls[0]?.[2]?.consumerKey as string
    expect(deleteDeveloperAppCredentialMock).toHaveBeenCalledWith(
      'admin@dasa.com.br',
      'my-app',
      usedKey,
    )
  })

  it('422 quando o app não tem produtos a herdar (sem credenciais)', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({ name: 'my-app', credentials: [] })
    await expect(createCredentialForUserApp(adminUser, 'my-app')).rejects.toMatchObject({
      statusCode: 422,
    })
    expect(generateDeveloperAppCredentialMock).not.toHaveBeenCalled()
  })

  it('422 quando a credencial preferida não tem produtos', async () => {
    getDeveloperAppMock.mockResolvedValueOnce({
      name: 'my-app',
      credentials: [{ consumerKey: 'k1', status: 'approved', apiProducts: [] }],
    })
    await expect(createCredentialForUserApp(adminUser, 'my-app')).rejects.toMatchObject({
      statusCode: 422,
    })
    expect(generateDeveloperAppCredentialMock).not.toHaveBeenCalled()
  })

  it('filtro parcial: mantém os ainda self-service e prossegue (não exige todos — diverge de createApp por design)', async () => {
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
    getDeveloperAppMock
      .mockResolvedValueOnce({
        name: 'my-app',
        credentials: [
          {
            consumerKey: 'k1',
            status: 'approved',
            issuedAt: '1780000000000',
            apiProducts: [{ apiproduct: 'p1' }, { apiproduct: 'p2' }],
          },
        ],
      })
      .mockResolvedValueOnce({
        name: 'my-app',
        credentials: [{ consumerKey: 'k1' }, { consumerKey: 'k2' }],
      })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1', 'p2'])
    loadAllProductIdsMock.mockResolvedValueOnce(['p1', 'token-service-product', 'oidc-idp-product'])
    generateDeveloperAppCredentialMock.mockResolvedValueOnce({ consumerKey: 'k2' })
    addApiProductsToDeveloperAppKeyMock.mockResolvedValueOnce({ consumerKey: 'k2' })

    await createCredentialForUserApp(partnerUser, 'my-app')

    // p2 caiu (domínio só libera p1); p1 mantido + support products no 2º passo.
    const usedKey = generateDeveloperAppCredentialMock.mock.calls[0]?.[2]?.consumerKey as string
    expect(addApiProductsToDeveloperAppKeyMock).toHaveBeenCalledWith(
      'p@cyrextech.net',
      'my-app',
      usedKey,
      ['p1', 'token-service-product', 'oidc-idp-product'],
    )
  })

  it('409 quando os produtos do app deixaram de ser self-service', async () => {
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
    getDeveloperAppMock.mockResolvedValueOnce({
      name: 'my-app',
      credentials: [
        {
          consumerKey: 'k1',
          status: 'approved',
          apiProducts: [{ apiproduct: 'p2' }],
        },
      ],
    })
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1', 'p2'])
    await expect(createCredentialForUserApp(partnerUser, 'my-app')).rejects.toMatchObject({
      statusCode: 409,
    })
    expect(generateDeveloperAppCredentialMock).not.toHaveBeenCalled()
  })

  it('propaga 404 do Apigee quando o app não existe', async () => {
    const err404 = Object.assign(new Error('not found'), { response: { status: 404 } })
    getDeveloperAppMock.mockRejectedValueOnce(err404)
    await expect(createCredentialForUserApp(adminUser, 'ghost')).rejects.toMatchObject({
      response: { status: 404 },
    })
    expect(generateDeveloperAppCredentialMock).not.toHaveBeenCalled()
  })
})
