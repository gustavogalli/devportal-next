import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  InMemoryPartnerAccessStore,
  __setPartnerAccessStoreForTests,
  defaultPartnerAccessConfig,
  hydratePartnerAccessFromStore,
  loadPartnerAccessConfig,
  savePartnerAccessConfigDurable,
  __resetPartnerAccessConfigForTests,
} from './index'

const mutableEnv = process.env as Record<string, string | undefined>

describe('partnerAccess durable store', () => {
  let store: InMemoryPartnerAccessStore

  beforeEach(() => {
    store = new InMemoryPartnerAccessStore()
    __setPartnerAccessStoreForTests(store)
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })
  afterEach(() => {
    __setPartnerAccessStoreForTests(null)
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('InMemory store: save → load roundtrip', async () => {
    const config = defaultPartnerAccessConfig()
    await store.save(config, 'admin')
    expect(await store.load()).toEqual(config)
  })

  it('load devolve null quando nunca salvo', async () => {
    expect(await store.load()).toBeNull()
  })

  it('savePartnerAccessConfigDurable persiste no store e atualiza o override em memória', async () => {
    const saved = await savePartnerAccessConfigDurable(
      { access: { enabled: true, fallbackMode: 'public' } },
      'admin',
    )
    expect(saved.access.fallbackMode).toBe('public')
    // store recebeu
    expect((await store.load())?.access.fallbackMode).toBe('public')
    // load síncrono reflete imediatamente (override em memória)
    expect(loadPartnerAccessConfig().access.fallbackMode).toBe('public')
  })

  it('hydratePartnerAccessFromStore aplica a config persistida no override', async () => {
    await store.save(
      { ...defaultPartnerAccessConfig(), access: { enabled: false, fallbackMode: 'deny' } },
      'admin',
    )
    // antes de hidratar, sem override → default (enabled true)
    expect(loadPartnerAccessConfig().access.enabled).toBe(true)
    const hydrated = await hydratePartnerAccessFromStore()
    expect(hydrated?.access.enabled).toBe(false)
    // agora o load síncrono reflete o persistido
    expect(loadPartnerAccessConfig().access.enabled).toBe(false)
  })

  it('hydrate devolve null quando store vazio (cai no env/default)', async () => {
    expect(await hydratePartnerAccessFromStore()).toBeNull()
  })

  it('save inválido propaga ZodError (não persiste)', async () => {
    await expect(
      savePartnerAccessConfigDurable({ access: { fallbackMode: 'invalido' } }, 'admin'),
    ).rejects.toThrow()
    expect(await store.load()).toBeNull()
  })
})
