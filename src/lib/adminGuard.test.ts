import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Mock NextAuth `auth()` para evitar carregar next-auth chain em jsdom.
vi.mock('@/auth', () => ({
  auth: vi.fn(async () => null),
}))

import { adminGate } from './adminGuard'

const mutableEnv = process.env as Record<string, string | undefined>
const reqWith = (h: Record<string, string> = {}) => new Request('http://localhost', { headers: h })

describe('adminGate', () => {
  const orig = process.env.NODE_ENV
  beforeEach(() => {
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = orig
  })

  it('401 quando sem auth', async () => {
    const r = await adminGate(reqWith())
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.response.status).toBe(401)
  })

  it('403 quando user não-admin', async () => {
    const r = await adminGate(reqWith({ 'x-dev-user-id': 'partner', 'x-dev-user-roles': 'authenticated' }))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.response.status).toBe(403)
      expect((await r.response.json()).message).toMatch(/administradores/)
    }
  })

  it('ok=true quando admin', async () => {
    const r = await adminGate(reqWith({ 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.user.id).toBe('admin')
  })
})
