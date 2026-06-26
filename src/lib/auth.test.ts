import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Mock NextAuth `auth()` — getCurrentUser fallthrough chama auth() em prod.
// Tests usam dev mode (X-Dev-* headers) então auth() não roda na maioria,
// mas o mock evita carregar NextAuth chain (next/server resolve issue jsdom).
vi.mock('@/auth', () => ({
  auth: vi.fn(async () => null),
}))

// PHASE5-02 — getCurrentUser revalida o status do usuário no store em cada
// request autenticado (JWT vive 30 dias; admin pode bloquear depois). Mock do
// store para controlar o status "ao vivo" sem tocar a Cloud SQL HML.
vi.mock('./usersStore', () => ({
  usersStore: { findById: vi.fn() },
}))

import { getCurrentUser, isAdmin } from './auth'
import { auth } from '@/auth'
import { usersStore } from './usersStore'
import type { User } from './userStoreTypes'

const mutableEnv = process.env as Record<string, string | undefined>

describe('getCurrentUser', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('retorna null em produção quando NextAuth session ausente (auth() mock = null)', async () => {
    mutableEnv.NODE_ENV = 'production'
    const req = new Request('http://localhost', {
      headers: { 'x-dev-user-id': 'alice' },
    })
    expect(await getCurrentUser(req)).toBeNull()
  })

  it('retorna null para NODE_ENV typoed (allowlist defensivo)', async () => {
    mutableEnv.NODE_ENV = 'PRODUCTION'
    const r1 = new Request('http://localhost', {
      headers: { 'x-dev-user-id': 'alice' },
    })
    expect(await getCurrentUser(r1)).toBeNull()

    mutableEnv.NODE_ENV = 'prod'
    const r2 = new Request('http://localhost', {
      headers: { 'x-dev-user-id': 'alice' },
    })
    expect(await getCurrentUser(r2)).toBeNull()
  })

  it('retorna null em dev quando não tem X-Dev-User-Id (e auth() null)', async () => {
    const req = new Request('http://localhost')
    expect(await getCurrentUser(req)).toBeNull()
  })

  it('lê X-Dev-User-Id em dev e devolve usuário sintético', async () => {
    const req = new Request('http://localhost', {
      headers: { 'x-dev-user-id': 'do_silva' },
    })
    expect(await getCurrentUser(req)).toEqual({
      id: 'do_silva',
      email: 'do_silva@dev.local',
      roles: [],
    })
  })

  it('aceita X-Dev-User-Email override (lowercased)', async () => {
    const req = new Request('http://localhost', {
      headers: {
        'x-dev-user-id': 'alice',
        'x-dev-user-email': 'alice@CyrexTech.NET',
      },
    })
    const user = await getCurrentUser(req)
    expect(user?.email).toBe('alice@cyrextech.net')
  })

  it('ignora X-Dev-User-Email mal-formado e cai no sintético', async () => {
    const req = new Request('http://localhost', {
      headers: {
        'x-dev-user-id': 'alice',
        'x-dev-user-email': 'not-an-email',
      },
    })
    const user = await getCurrentUser(req)
    expect(user?.email).toBe('alice@dev.local')
  })

  it('parseia X-Dev-User-Roles (CSV) e ignora roles malformados', async () => {
    const req = new Request('http://localhost', {
      headers: {
        'x-dev-user-id': 'alice',
        'x-dev-user-roles': 'authenticated, administrator, has space here, bad@char',
      },
    })
    const user = await getCurrentUser(req)
    expect(user?.roles).toEqual(['authenticated', 'administrator'])
  })

  it('deduplica roles', async () => {
    const req = new Request('http://localhost', {
      headers: {
        'x-dev-user-id': 'alice',
        'x-dev-user-roles': 'administrator,administrator,authenticated',
      },
    })
    const user = await getCurrentUser(req)
    expect(user?.roles).toEqual(['administrator', 'authenticated'])
  })

  it('rejeita IDs com caracteres não-sanitizados (injection guard)', async () => {
    for (const bogus of [
      'alice@example.com',
      'alice<script>',
      'alice"evil',
      'alice with space',
      '',
    ]) {
      const req = new Request('http://localhost', {
        headers: { 'x-dev-user-id': bogus },
      })
      expect(await getCurrentUser(req)).toBeNull()
    }
  })

  it('aceita NODE_ENV=test (vitest define automático)', async () => {
    mutableEnv.NODE_ENV = 'test'
    const req = new Request('http://localhost', {
      headers: { 'x-dev-user-id': 'tester' },
    })
    const user = await getCurrentUser(req)
    expect(user?.id).toBe('tester')
  })
})

describe('getCurrentUser — revalidação de status pós-login (PHASE5-02)', () => {
  const originalNodeEnv = process.env.NODE_ENV

  function liveUser(status: User['status']): User {
    return {
      id: 'uuid-42',
      uid: 42,
      username: 'user.name',
      email: 'user@dasa.com.br',
      emailVerified: new Date(),
      passwordHash: '$argon2id$dummy',
      firstName: 'Given',
      lastName: 'Family',
      roles: ['authenticated'],
      status,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  }

  beforeEach(() => {
    mutableEnv.NODE_ENV = 'production'
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'uuid-42', email: 'user@dasa.com.br', roles: ['administrator'] },
    } as never)
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('usa STATUS e PAPÉIS frescos do store (não do JWT) — admin revogado perde o acesso', async () => {
    // O JWT/sessão diz `administrator`, mas o store já rebaixou para
    // `authenticated`. Os papéis retornados devem vir do store (frescos), senão
    // um admin revogado manteria o poder por até ~30 dias (vida do JWT).
    vi.mocked(usersStore.findById).mockResolvedValueOnce(liveUser('active'))
    const user = await getCurrentUser(new Request('http://localhost'))
    expect(user).toEqual({
      id: 'uuid-42',
      email: 'user@dasa.com.br',
      roles: ['authenticated'], // do liveUser — NÃO o ['administrator'] do JWT
      uid: 42,
      username: 'user.name',
      firstName: 'Given',
      lastName: 'Family',
    })
    expect(usersStore.findById).toHaveBeenCalledWith('uuid-42')
  })

  it('reflete administrator quando o store ainda concede o papel', async () => {
    vi.mocked(usersStore.findById).mockResolvedValueOnce({
      ...liveUser('active'),
      roles: ['administrator', 'authenticated'],
    })
    const user = await getCurrentUser(new Request('http://localhost'))
    expect(user?.roles).toEqual(['administrator', 'authenticated'])
  })

  it('retorna null quando o usuário foi bloqueado APÓS o JWT ser emitido', async () => {
    vi.mocked(usersStore.findById).mockResolvedValueOnce(liveUser('blocked'))
    expect(await getCurrentUser(new Request('http://localhost'))).toBeNull()
  })

  it('retorna null quando o usuário não existe mais no store (removido)', async () => {
    vi.mocked(usersStore.findById).mockResolvedValueOnce(null)
    expect(await getCurrentUser(new Request('http://localhost'))).toBeNull()
  })

  it('fail-closed: retorna null quando o store lança (DB indisponível)', async () => {
    vi.mocked(usersStore.findById).mockRejectedValueOnce(new Error('db down'))
    expect(await getCurrentUser(new Request('http://localhost'))).toBeNull()
  })
})

describe('isAdmin', () => {
  it('true para user com role administrator', () => {
    expect(isAdmin({ id: 'u', email: 'u@x', roles: ['administrator'] })).toBe(true)
  })

  it('false para user sem role administrator', () => {
    expect(isAdmin({ id: 'u', email: 'u@x', roles: ['authenticated'] })).toBe(false)
  })

  it('false para roles vazias', () => {
    expect(isAdmin({ id: 'u', email: 'u@x', roles: [] })).toBe(false)
  })

  it('case-sensitive — "Administrator" NÃO bate', () => {
    expect(isAdmin({ id: 'u', email: 'u@x', roles: ['Administrator'] })).toBe(false)
  })
})
