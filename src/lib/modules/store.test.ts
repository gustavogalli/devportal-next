// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { InMemoryModuleStore, ModuleStoreError } from './store'
import { MODULE_CATALOG, isValidModuleName } from './catalog'

describe('module catalog', () => {
  it('isValidModuleName', () => {
    expect(isValidModuleName('taxonomy')).toBe(true)
    expect(isValidModuleName('fantasma')).toBe(false)
  })
})

describe('InMemoryModuleStore', () => {
  let store: InMemoryModuleStore
  beforeEach(() => {
    store = new InMemoryModuleStore()
  })

  it('lista todos os módulos do catálogo com estado default', async () => {
    const mods = await store.list()
    expect(mods).toHaveLength(MODULE_CATALOG.length)
    // core sempre habilitado
    expect(mods.find((m) => m.machineName === 'catalog')!.enabled).toBe(true)
  })

  it('desabilita um módulo opcional', async () => {
    const updated = await store.setEnabled('taxonomy', false)
    expect(updated.enabled).toBe(false)
    expect((await store.list()).find((m) => m.machineName === 'taxonomy')!.enabled).toBe(false)
  })

  it('reabilita um módulo', async () => {
    await store.setEnabled('search', false)
    const re = await store.setEnabled('search', true)
    expect(re.enabled).toBe(true)
  })

  it('módulo core não pode ser desativado → 422', async () => {
    await expect(store.setEnabled('catalog', false)).rejects.toMatchObject({ statusCode: 422 })
  })

  it('módulo desconhecido → 404', async () => {
    await expect(store.setEnabled('fantasma', false)).rejects.toBeInstanceOf(ModuleStoreError)
    await expect(store.setEnabled('fantasma', false)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('seed inicial respeita override (módulo opcional desligado)', async () => {
    const seeded = new InMemoryModuleStore({ sandbox: false })
    expect((await seeded.list()).find((m) => m.machineName === 'sandbox')!.enabled).toBe(false)
  })
})
