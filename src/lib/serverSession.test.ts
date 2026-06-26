import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { headersMock } = vi.hoisted(() => ({ headersMock: vi.fn() }))

vi.mock('next/headers', () => ({
  headers: headersMock,
}))

const mutableEnv = process.env as Record<string, string | undefined>

describe('getServerSession (Phase 3 Wave 12 batch 7)', () => {
  const origEnv = process.env.NODE_ENV

  beforeEach(() => {
    headersMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = origEnv
  })

  function mockHeaders(map: Record<string, string>): void {
    // next/headers retorna ReadonlyHeaders (extends Headers). Em test, mockamos
    // com Headers real para que new Request() aceite via HeadersInit.
    headersMock.mockResolvedValue(new Headers(map))
  }

  it('retorna unauthenticated quando sem headers de dev', async () => {
    mockHeaders({})
    const { getServerSession } = await import('./serverSession')
    const session = await getServerSession()
    expect(session.authenticated).toBe(false)
    expect(session.user).toBeNull()
    expect(session.isAdmin).toBe(false)
  })

  it('retorna authenticated com user quando x-dev-user-id presente em dev', async () => {
    mockHeaders({
      'x-dev-user-id': 'alice',
      'x-dev-user-email': 'alice@dasa.com.br',
      'x-dev-user-roles': 'authenticated',
    })
    const { getServerSession } = await import('./serverSession')
    const session = await getServerSession()
    expect(session.authenticated).toBe(true)
    if (session.authenticated) {
      expect(session.user.id).toBe('alice')
      expect(session.user.email).toBe('alice@dasa.com.br')
      expect(session.user.roles).toEqual(['authenticated'])
      expect(session.isAdmin).toBe(false)
    }
  })

  it('isAdmin=true quando roles inclui administrator', async () => {
    mockHeaders({
      'x-dev-user-id': 'admin1',
      'x-dev-user-roles': 'authenticated,administrator',
    })
    const { getServerSession } = await import('./serverSession')
    const session = await getServerSession()
    expect(session.authenticated).toBe(true)
    expect(session.isAdmin).toBe(true)
  })

  it('retorna unauthenticated em produção (auth stub não vale em prod)', async () => {
    mutableEnv.NODE_ENV = 'production'
    mockHeaders({ 'x-dev-user-id': 'alice' })
    const { getServerSession } = await import('./serverSession')
    const session = await getServerSession()
    expect(session.authenticated).toBe(false)
  })
})
