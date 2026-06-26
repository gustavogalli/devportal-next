import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from './auth'

const { listAppsForUserMock, listCatalogMock } = vi.hoisted(() => ({
  listAppsForUserMock: vi.fn(),
  listCatalogMock: vi.fn(),
}))

vi.mock('./appsService', () => ({ listAppsForUser: listAppsForUserMock }))
vi.mock('./catalogService', () => ({ listCatalog: listCatalogMock }))

import { getWorkspace } from './workspaceService'

const adminUser: CurrentUser = {
  id: 'admin',
  email: 'a@dasa.com.br',
  roles: ['administrator'],
}

const emptyAccessPolicy = {
  enabled: true,
  bypass: false,
  approvalEnabled: true,
  emailNotificationsReady: false,
  fallbackMode: 'deny' as const,
  domain: '',
  partnerLabel: '',
  group: '',
  matchedRules: [],
  allowedProducts: [],
  allowedApiSlugs: [],
  message: '',
}

describe('getWorkspace (Wave 6.1)', () => {
  beforeEach(() => {
    listAppsForUserMock.mockReset()
    listCatalogMock.mockReset()
  })
  afterEach(() => {
    listAppsForUserMock.mockReset()
    listCatalogMock.mockReset()
  })

  it('agrega counts + escolhe latestApp por lastModifiedAt desc (O(n) findMax)', async () => {
    listAppsForUserMock.mockResolvedValueOnce({
      items: [
        { id: '1', name: 'old', lastModifiedAt: '2026-01-01T00:00:00Z' },
        { id: '2', name: 'recent', lastModifiedAt: '2026-06-10T00:00:00Z' },
        { id: '3', name: 'mid', lastModifiedAt: '2026-03-15T00:00:00Z' },
      ],
    })
    listCatalogMock.mockResolvedValueOnce({
      items: [{}, {}, {}],
      accessPolicy: { ...emptyAccessPolicy, bypass: true },
    })

    const ws = await getWorkspace(adminUser)
    expect(ws.catalogCount).toBe(3)
    expect(ws.appCount).toBe(3)
    expect(ws.latestApp?.name).toBe('recent')
    expect(ws.partnerAccess.bypass).toBe(true)
  })

  it('latestApp = null quando user sem apps', async () => {
    listAppsForUserMock.mockResolvedValueOnce({ items: [] })
    listCatalogMock.mockResolvedValueOnce({ items: [], accessPolicy: emptyAccessPolicy })
    const ws = await getWorkspace(adminUser)
    expect(ws.latestApp).toBeNull()
    expect(ws.appCount).toBe(0)
  })

  it('falha de apps degrada graciosamente + LOGA erro (HIGH-OPS-01 fix)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listAppsForUserMock.mockRejectedValueOnce(new Error('Apigee 503'))
    listCatalogMock.mockResolvedValueOnce({
      items: [{}],
      accessPolicy: emptyAccessPolicy,
    })

    const ws = await getWorkspace(adminUser)
    expect(ws.appCount).toBe(0)
    expect(ws.latestApp).toBeNull()
    expect(ws.catalogCount).toBe(1)
    // Confirma que erro foi LOGADO (não engolido silencioso).
    expect(consoleSpy).toHaveBeenCalledWith(
      '[workspaceService.safeApps]',
      'Apigee 503',
      { userId: 'admin' },
    )
    consoleSpy.mockRestore()
  })

  it('falha de catálogo loga + retorna sinal claro na partnerAccess', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listAppsForUserMock.mockResolvedValueOnce({ items: [{ id: '1', name: 'a' }] })
    listCatalogMock.mockRejectedValueOnce(new Error('Drupal 503'))

    const ws = await getWorkspace(adminUser)
    expect(ws.appCount).toBe(1)
    expect(ws.catalogCount).toBe(0)
    expect(ws.partnerAccess.message).toMatch(/Catalogo temporariamente/)
    expect(consoleSpy).toHaveBeenCalledWith(
      '[workspaceService.safeCatalog]',
      'Drupal 503',
      { userId: 'admin' },
    )
    consoleSpy.mockRestore()
  })

  it('lastModifiedAt vazios — pickLatestApp não loop nem null bug', async () => {
    listAppsForUserMock.mockResolvedValueOnce({
      items: [
        { id: '1', name: 'a', lastModifiedAt: '' },
        { id: '2', name: 'b', lastModifiedAt: '' },
      ],
    })
    listCatalogMock.mockResolvedValueOnce({ items: [], accessPolicy: emptyAccessPolicy })
    const ws = await getWorkspace(adminUser)
    // Todos sem timestamp → retorna o primeiro (não null)
    expect(ws.latestApp?.id).toBe('1')
  })
})
