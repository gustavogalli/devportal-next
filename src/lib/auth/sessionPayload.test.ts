import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from '../auth'

const { loadSelfServiceProductIdsMock } = vi.hoisted(() => ({
  loadSelfServiceProductIdsMock: vi.fn(),
}))

vi.mock('../productsService', () => ({
  loadSelfServiceProductIds: loadSelfServiceProductIdsMock,
}))

import { buildSessionPayload } from './sessionPayload'

const mutableEnv = process.env as Record<string, string | undefined>

const adminUser: CurrentUser = {
  id: 'admin-uuid',
  email: 'admin@dasa.com.br',
  roles: ['administrator'],
}
const partnerUser: CurrentUser = {
  id: 'cyrex-uuid',
  email: 'user@cyrextech.net',
  roles: ['authenticated'],
}

describe('buildSessionPayload', () => {
  beforeEach(() => {
    loadSelfServiceProductIdsMock.mockReset()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })
  afterEach(() => {
    loadSelfServiceProductIdsMock.mockReset()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('sem usuário → {authenticated:false, user:null}', async () => {
    expect(await buildSessionPayload(null)).toEqual({
      authenticated: false,
      user: null,
    })
    // Não deve nem tentar resolver products quando não há sessão.
    expect(loadSelfServiceProductIdsMock).not.toHaveBeenCalled()
  })

  it('usuário autenticado → shape de sessão com uid/email/username/roles', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1', 'p2'])
    const payload = await buildSessionPayload(adminUser)
    expect(payload.authenticated).toBe(true)
    if (!payload.authenticated) throw new Error('esperado autenticado')
    // Sem uid numérico no CurrentUser (id não-numérico) → fallback 0.
    expect(payload.user.uid).toBe(0)
    expect(payload.user.email).toBe('admin@dasa.com.br')
    expect(payload.user.username).toBe('admin')
    expect(payload.user.displayName).toBe('admin')
    expect(payload.user.roles).toEqual(['administrator'])
    // admin recebe bypass na política de parceiro.
    expect(payload.user.partnerAccess.bypass).toBe(true)
  })

  it('shape real: uid numérico, username/displayName e nome vêm do perfil', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    const payload = await buildSessionPayload({
      id: 'uuid-alice',
      uid: 42,
      username: 'alice.silva',
      email: 'alice@dasa.com.br',
      firstName: 'Alice',
      lastName: 'Silva',
      roles: ['authenticated'],
    })
    if (!payload.authenticated) throw new Error('esperado autenticado')
    expect(payload.user.uid).toBe(42)
    expect(payload.user.username).toBe('alice.silva')
    expect(payload.user.displayName).toBe('alice.silva')
    expect(payload.user.firstName).toBe('Alice')
    expect(payload.user.lastName).toBe('Silva')
  })

  it('partner sem rule → bypass=false e products vazios', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce(['p1'])
    const payload = await buildSessionPayload(partnerUser)
    if (!payload.authenticated) throw new Error('esperado autenticado')
    expect(payload.user.username).toBe('user')
    expect(payload.user.partnerAccess.bypass).toBe(false)
    expect(payload.user.partnerAccess.allowedProducts).toEqual([])
  })

  it('fail-soft: erro ao carregar products não derruba a sessão', async () => {
    loadSelfServiceProductIdsMock.mockRejectedValueOnce(new Error('Apigee down'))
    const payload = await buildSessionPayload(partnerUser)
    expect(payload.authenticated).toBe(true)
    if (!payload.authenticated) throw new Error('esperado autenticado')
    expect(payload.user.partnerAccess.allowedProducts).toEqual([])
  })

  it('username cai no uid quando email não tem @', async () => {
    loadSelfServiceProductIdsMock.mockResolvedValueOnce([])
    const payload = await buildSessionPayload({
      id: 'fallback-id',
      email: 'semarroba',
      roles: [],
    })
    if (!payload.authenticated) throw new Error('esperado autenticado')
    expect(payload.user.username).toBe('fallback-id')
    expect(payload.user.displayName).toBe('fallback-id')
  })
})
