import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from './auth'

const { loadSelfServiceProductIdsMock, listAppsForUserMock } = vi.hoisted(() => ({
  loadSelfServiceProductIdsMock: vi.fn(),
  listAppsForUserMock: vi.fn(),
}))

vi.mock('./productsService', () => ({
  loadSelfServiceProductIds: loadSelfServiceProductIdsMock,
}))
vi.mock('./appsService', () => ({
  listAppsForUser: listAppsForUserMock,
}))

import { getProfile } from './profileService'

const mutableEnv = process.env as Record<string, string | undefined>

const adminUser: CurrentUser = {
  id: 'admin',
  email: 'admin@dasa.com.br',
  roles: ['administrator'],
}
const partnerUser: CurrentUser = {
  id: 'cyrex',
  email: 'user@cyrextech.net',
  roles: ['authenticated'],
}

describe('getProfile', () => {
  beforeEach(() => {
    loadSelfServiceProductIdsMock.mockReset()
    listAppsForUserMock.mockReset()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  afterEach(() => {
    loadSelfServiceProductIdsMock.mockReset()
    listAppsForUserMock.mockReset()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('admin recebe partnerAccess.bypass=true + appCount real', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1', 'p2'])
    listAppsForUserMock.mockResolvedValueOnce({
      items: [{ name: 'a1' }, { name: 'a2' }, { name: 'a3' }],
    })

    const profile = await getProfile(adminUser)
    expect(profile.uid).toBe('admin')
    expect(profile.email).toBe('admin@dasa.com.br')
    expect(profile.username).toBe('admin')
    expect(profile.roles).toEqual(['administrator'])
    expect(profile.developerId).toBeNull()
    expect(profile.appCount).toBe(3)
    expect(profile.partnerAccess.bypass).toBe(true)
    expect(profile.partnerAccess.allowedProducts).toEqual(['p1', 'p2'])
  })

  it('partner user — partnerAccess.bypass=false quando sem rule', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1'])
    listAppsForUserMock.mockResolvedValueOnce({ items: [] })

    const profile = await getProfile(partnerUser)
    expect(profile.partnerAccess.bypass).toBe(false)
    expect(profile.partnerAccess.allowedProducts).toEqual([])
    expect(profile.username).toBe('user')
    expect(profile.appCount).toBe(0)
  })

  it('appCount cai pra 0 quando Apigee devolve 404 (developer não registrado ainda)', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    listAppsForUserMock.mockRejectedValueOnce(new Error('404 NOT_FOUND'))

    const profile = await getProfile(partnerUser)
    expect(profile.appCount).toBe(0)
    // E o resto do profile carrega normalmente.
    expect(profile.uid).toBe('cyrex')
  })

  it('username cai no id quando email não tem @', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    listAppsForUserMock.mockResolvedValueOnce({ items: [] })

    const profile = await getProfile({
      id: 'fallback-id',
      email: 'bademail',
      roles: [],
    })
    expect(profile.username).toBe('fallback-id')
    expect(profile.displayName).toBe('fallback-id')
  })

  it('usa uid numérico + username/nome reais e deriva displayName (#7/#11/#18)', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    listAppsForUserMock.mockResolvedValueOnce({ items: [] })

    const profile = await getProfile({
      id: 'uuid-1',
      uid: 42,
      email: 'alice@dasa.com.br',
      username: 'alice.silva',
      firstName: 'Alice',
      lastName: 'Silva',
      roles: ['authenticated'],
    })

    expect(profile.uid).toBe('42')
    expect(profile.username).toBe('alice.silva')
    expect(profile.firstName).toBe('Alice')
    expect(profile.lastName).toBe('Silva')
    expect(profile.displayName).toBe('Alice Silva')
    // developerId é graceful → null sem Apigee configurado no teste.
    expect(profile.developerId).toBeNull()
  })

  it('faz chamadas em paralelo (Promise.all)', async () => {
    let productsResolveTime = 0
    let appsResolveTime = 0
    let startTime = 0
    loadSelfServiceProductIdsMock.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20))
      productsResolveTime = Date.now() - startTime
      return []
    })
    listAppsForUserMock.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20))
      appsResolveTime = Date.now() - startTime
      return { items: [] }
    })

    startTime = Date.now()
    await getProfile(adminUser)
    // Se serial, total seria ~40ms. Em paralelo, ambos terminam ~20ms +
    // pequena variância (não > 35ms).
    expect(Math.max(productsResolveTime, appsResolveTime)).toBeLessThan(35)
  })
})
