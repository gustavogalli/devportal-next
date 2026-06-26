import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createUser,
  hashPassword,
  loginInputSchema,
  registerInputSchema,
  UserServiceError,
  validateCredentials,
  verifyPassword,
} from './userService'
import {
  UserStoreError,
  type NewUser,
  type User,
  type UserStore,
} from './userStoreTypes'
import { __resetEnvForTests } from './env'
import * as passwordHashModule from './passwordHash'

// Fake UserStore — inline, sem dependência de arquivo separado. Implementa
// a interface UserStore para testes unitários do userService. HML usa real
// (usersStore.ts) — este fake é APENAS para o test runner.
class FakeUserStore implements UserStore {
  private byId = new Map<string, User>()
  private byEmail = new Map<string, string>()
  private byUsername = new Map<string, string>()

  async findByEmail(email: string): Promise<User | null> {
    const id = this.byEmail.get(email.toLowerCase())
    if (!id) return null
    return this.byId.get(id) ?? null
  }

  async findByUsername(username: string): Promise<User | null> {
    const id = this.byUsername.get(username.toLowerCase())
    if (!id) return null
    return this.byId.get(id) ?? null
  }

  async findById(id: string): Promise<User | null> {
    return this.byId.get(id) ?? null
  }

  async create(input: NewUser): Promise<User> {
    const emailLower = input.email.toLowerCase()
    if (this.byEmail.has(emailLower)) {
      throw new UserStoreError('Email já cadastrado.', 'EMAIL_TAKEN')
    }
    const now = new Date()
    const user: User = {
      id: input.id ?? crypto.randomUUID(),
      email: input.email,
      emailVerified: input.emailVerified ?? null,
      passwordHash: input.passwordHash,
      firstName: input.firstName ?? null,
      lastName: input.lastName ?? null,
      roles: input.roles ?? [],
      status: input.status ?? 'pending',
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
    }
    this.byId.set(user.id, user)
    this.byEmail.set(emailLower, user.id)
    if (input.username) this.byUsername.set(input.username.toLowerCase(), user.id)
    return user
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const user = this.byId.get(userId)
    if (!user) throw new UserStoreError('User não encontrado.', 'NOT_FOUND')
    this.byId.set(userId, { ...user, passwordHash, updatedAt: new Date() })
  }

  async markEmailVerified(userId: string): Promise<void> {
    const user = this.byId.get(userId)
    if (!user) throw new UserStoreError('User não encontrado.', 'NOT_FOUND')
    this.byId.set(userId, {
      ...user,
      emailVerified: new Date(),
      status: 'active',
      updatedAt: new Date(),
    })
  }

  async updateStatus(userId: string, status: User['status']): Promise<void> {
    const user = this.byId.get(userId)
    if (!user) throw new UserStoreError('User não encontrado.', 'NOT_FOUND')
    this.byId.set(userId, { ...user, status, updatedAt: new Date() })
  }

  async listPendingApproval(limit = 100): Promise<User[]> {
    const out: User[] = []
    for (const u of this.byId.values()) {
      if (u.status === 'pending' && u.emailVerified !== null) out.push(u)
    }
    out.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    return out.slice(0, limit)
  }

  async listAll(limit = 500): Promise<User[]> {
    return [...this.byId.values()]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, limit)
  }

  async tryTransitionStatus(
    userId: string,
    from: User['status'],
    to: User['status'],
  ): Promise<boolean> {
    const u = this.byId.get(userId)
    if (!u) return false
    if (u.status !== from) return false
    this.byId.set(userId, { ...u, status: to, updatedAt: new Date() })
    return true
  }
}

const mutableEnv = process.env as Record<string, string | undefined>

describe('userService', () => {
  let store: FakeUserStore

  beforeEach(() => {
    store = new FakeUserStore()
    __resetEnvForTests()
    mutableEnv.NODE_ENV = 'development'
    // Argon2 mais rápido para testes (memoryCost=12 → 4MiB).
    mutableEnv.ARGON2_MEMORY_COST = '12'
    mutableEnv.ARGON2_TIME_COST = '2'
    mutableEnv.ARGON2_PARALLELISM = '1'
  })

  afterEach(() => {
    __resetEnvForTests()
    delete mutableEnv.ARGON2_MEMORY_COST
    delete mutableEnv.ARGON2_TIME_COST
    delete mutableEnv.ARGON2_PARALLELISM
  })

  describe('Zod schemas', () => {
    it('registerInputSchema aceita input válido', () => {
      const r = registerInputSchema.parse({
        email: 'Alice@example.com',
        password: 'StrongPass123!',
        firstName: 'Alice',
      })
      expect(r.email).toBe('alice@example.com')
      expect(r.password).toBe('StrongPass123!')
    })

    it('registerInputSchema rejeita password curta', () => {
      expect(() =>
        registerInputSchema.parse({ email: 'a@b.com', password: 'short' }),
      ).toThrow()
    })

    it('registerInputSchema rejeita email inválido', () => {
      expect(() =>
        registerInputSchema.parse({ email: 'not-email', password: 'StrongPass123!' }),
      ).toThrow()
    })

    it('loginInputSchema faz trim do identifier (email ou usuário)', () => {
      const r = loginInputSchema.parse({
        identifier: '  Alice@Example.com  ',
        password: 'whatever',
      })
      expect(r.identifier).toBe('Alice@Example.com')
    })

    it('loginInputSchema aceita username como identifier', () => {
      const r = loginInputSchema.parse({ identifier: 'joao.silva', password: 'x' })
      expect(r.identifier).toBe('joao.silva')
    })

    it('loginInputSchema rejeita identifier vazio', () => {
      expect(() => loginInputSchema.parse({ identifier: '', password: 'x' })).toThrow()
    })
  })

  describe('hashPassword / verifyPassword', () => {
    it('hash + verify retorna true', async () => {
      const hash = await hashPassword('StrongPass123!')
      expect(hash).toMatch(/^\$argon2id/)
      expect(await verifyPassword(hash, 'StrongPass123!')).toBe(true)
    })

    it('verify retorna false para senha errada', async () => {
      const hash = await hashPassword('StrongPass123!')
      expect(await verifyPassword(hash, 'wrong')).toBe(false)
    })

    it('verify retorna false para hash malformado', async () => {
      expect(await verifyPassword('not-a-hash', 'anything')).toBe(false)
    })
  })

  describe('createUser', () => {
    it('cria user pending + emailVerified=null (fluxo Drupal admin-approval default)', async () => {
      const u = await createUser(
        { email: 'Alice@Example.com', password: 'StrongPass123!' },
        { store },
      )
      expect(u.email).toBe('alice@example.com')
      expect(u.status).toBe('pending')
      expect(u.roles).toEqual(['authenticated'])
      expect(u.emailVerified).toBe(false)
    })

    it('autoActivate=true cria user active (skip flow para tests/dev)', async () => {
      const u = await createUser(
        { email: 'auto@dasa.com.br', password: 'StrongPass123!' },
        { store, autoActivate: true },
      )
      expect(u.status).toBe('active')
      expect(u.emailVerified).toBe(true)
    })

    it('falha 409 quando email já cadastrado', async () => {
      await createUser({ email: 'a@b.com', password: 'StrongPass123!' }, { store })
      await expect(
        createUser({ email: 'a@b.com', password: 'OtherPass456!' }, { store }),
      ).rejects.toMatchObject({ statusCode: 409, code: 'EMAIL_TAKEN' })
    })

    it('email comparison é case-insensitive', async () => {
      await createUser(
        { email: 'Alice@Example.com', password: 'StrongPass123!' },
        { store },
      )
      await expect(
        createUser({ email: 'ALICE@example.com', password: 'OtherPass456!' }, { store }),
      ).rejects.toMatchObject({ statusCode: 409 })
    })
  })

  describe('validateCredentials', () => {
    it('rejeita login com email não cadastrado', async () => {
      await expect(
        validateCredentials({ identifier: 'nobody@example.com', password: 'whatever' }, { store }),
      ).rejects.toMatchObject({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
      })
    })

    it('rejeita login com senha errada (conta ativa)', async () => {
      // A conta precisa estar ativa: o gate de status roda ANTES da senha, então
      // só contas ativas chegam à verificação de senha.
      await createUser(
        { email: 'a@b.com', password: 'StrongPass123!' },
        { store, autoActivate: true },
      )
      await expect(
        validateCredentials({ identifier: 'a@b.com', password: 'wrong' }, { store }),
      ).rejects.toMatchObject({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
      })
    })

    it('rejeita login pending+emailVerified=null com EMAIL_NOT_VERIFIED (clique link)', async () => {
      const passwordHash = await hashPassword('StrongPass123!')
      await store.create({
        email: 'pending@dasa.com.br',
        passwordHash,
        roles: ['authenticated'],
        status: 'pending',
        emailVerified: null,
      })
      await expect(
        validateCredentials(
          { identifier: 'pending@dasa.com.br', password: 'StrongPass123!' },
          { store },
        ),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'EMAIL_NOT_VERIFIED',
      })
    })

    it('rejeita login pending+emailVerified=Date com PENDING_ADMIN_APPROVAL', async () => {
      const passwordHash = await hashPassword('StrongPass123!')
      await store.create({
        email: 'pendingadmin@dasa.com.br',
        passwordHash,
        roles: ['authenticated'],
        status: 'pending',
        emailVerified: new Date(),
      })
      await expect(
        validateCredentials(
          { identifier: 'pendingadmin@dasa.com.br', password: 'StrongPass123!' },
          { store },
        ),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'PENDING_ADMIN_APPROVAL',
      })
    })

    it('rejeita login com user blocked', async () => {
      const passwordHash = await hashPassword('StrongPass123!')
      await store.create({
        email: 'blocked@dasa.com.br',
        passwordHash,
        roles: ['authenticated'],
        status: 'blocked',
        emailVerified: new Date(),
      })
      await expect(
        validateCredentials(
          { identifier: 'blocked@dasa.com.br', password: 'StrongPass123!' },
          { store },
        ),
      ).rejects.toMatchObject({ statusCode: 403, code: 'BLOCKED' })
    })

    it('login OK para user active (via autoActivate)', async () => {
      await createUser(
        { email: 'active@dasa.com.br', password: 'StrongPass123!' },
        { store, autoActivate: true },
      )
      const user = await validateCredentials(
        { identifier: 'active@dasa.com.br', password: 'StrongPass123!' },
        { store },
      )
      expect(user.status).toBe('active')
      expect(user.emailVerified).toBe(true)
    })

    it('rejeita login com hash legacy phpass $S$ retornando 426 LEGACY_HASH_RESET_REQUIRED', async () => {
      await store.create({
        email: 'legacy@dasa.com.br',
        passwordHash: '$S$Daabcdefgh.ijklmnopqr.stuvwxyz123456789ABCDEFGHIJK',
        roles: ['authenticated'],
        status: 'active',
      })
      await expect(
        validateCredentials(
          { identifier: 'legacy@dasa.com.br', password: 'StrongPass123!' },
          { store },
        ),
      ).rejects.toMatchObject({
        statusCode: 426,
        code: 'LEGACY_HASH_RESET_REQUIRED',
      })
    })

    // PHASE5-01 (review adversarial) — timing oracle.
    it('verifica o dummy com os MESMOS params argon2 de um user real (defesa de timing)', async () => {
      const verifySpy = vi.spyOn(passwordHashModule, 'verifyPassword')
      await expect(
        validateCredentials(
          { identifier: 'ghost@dasa.com.br', password: 'StrongPass123!' },
          { store },
        ),
      ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' })

      // O caminho "email não existe" precisa verificar uma senha mesmo assim,
      // gastando o mesmo trabalho memory-hard de um login real.
      expect(verifySpy).toHaveBeenCalledTimes(1)
      const dummyHash = verifySpy.mock.calls[0]?.[0] as string
      verifySpy.mockRestore()

      // Propriedade de segurança: o dummy deve ser um argon2id bem-formado COM
      // os mesmos parâmetros (m,t,p) que `hashPassword` usa para users reais.
      // O dummy antigo era um literal fixo `m=65536,t=2,p=1`, divergindo do
      // `argonOpts()` configurado → verify mais lento/rápido que o real →
      // diff de tempo detectável (timing oracle de existência de email).
      expect(passwordHashModule.detectHashAlgorithm(dummyHash)).toBe('argon2id')
      const realHash = await hashPassword('StrongPass123!')
      const paramsOf = (h: string) =>
        h.match(/\$argon2id\$v=\d+\$(m=\d+,t=\d+,p=\d+)\$/)?.[1]
      expect(paramsOf(dummyHash)).toBe(paramsOf(realHash))
    })

    it('login por nome de usuário (identifier sem @) resolve via findByUsername', async () => {
      const passwordHash = await hashPassword('StrongPass123!')
      await store.create({
        email: 'joao@dasa.com.br',
        username: 'joao.silva',
        passwordHash,
        roles: ['authenticated'],
        status: 'active',
        emailVerified: new Date(),
      })
      const user = await validateCredentials(
        { identifier: 'joao.silva', password: 'StrongPass123!' },
        { store },
      )
      expect(user.email).toBe('joao@dasa.com.br')
      expect(user.status).toBe('active')
    })

    it('username é case-insensitive', async () => {
      const passwordHash = await hashPassword('StrongPass123!')
      await store.create({
        email: 'maria@dasa.com.br',
        username: 'Maria.Souza',
        passwordHash,
        roles: ['authenticated'],
        status: 'active',
        emailVerified: new Date(),
      })
      const user = await validateCredentials(
        { identifier: 'maria.souza', password: 'StrongPass123!' },
        { store },
      )
      expect(user.email).toBe('maria@dasa.com.br')
    })

    it('conta bloqueada nega sem verificar o hash REAL, mas roda verify DUMMY (defesa de timing)', async () => {
      const passwordHash = await hashPassword('StrongPass123!')
      await store.create({
        email: 'blocked2@dasa.com.br',
        passwordHash,
        roles: ['authenticated'],
        status: 'blocked',
        emailVerified: new Date(),
      })
      const verifySpy = vi.spyOn(passwordHashModule, 'verifyPassword')
      await expect(
        validateCredentials(
          { identifier: 'blocked2@dasa.com.br', password: 'qualquer-senha' },
          { store },
        ),
      ).rejects.toMatchObject({ statusCode: 403, code: 'BLOCKED' })
      // Defesa de timing: um verify DUMMY roda (mesmo custo argon2 de um login
      // ativo) para o tempo não revelar a conta bloqueada…
      expect(verifySpy).toHaveBeenCalled()
      // …mas a senha NUNCA é verificada contra o hash REAL do usuário.
      expect(verifySpy).not.toHaveBeenCalledWith(passwordHash, expect.anything())
      verifySpy.mockRestore()
    })

    it('conta pending nega sem verificar o hash REAL, mas roda verify DUMMY (defesa de timing)', async () => {
      const passwordHash = await hashPassword('StrongPass123!')
      await store.create({
        email: 'pending2@dasa.com.br',
        passwordHash,
        roles: ['authenticated'],
        status: 'pending',
        emailVerified: null,
      })
      const verifySpy = vi.spyOn(passwordHashModule, 'verifyPassword')
      await expect(
        validateCredentials(
          { identifier: 'pending2@dasa.com.br', password: 'senha-errada' },
          { store },
        ),
      ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_NOT_VERIFIED' })
      expect(verifySpy).toHaveBeenCalled()
      expect(verifySpy).not.toHaveBeenCalledWith(passwordHash, expect.anything())
      verifySpy.mockRestore()
    })
  })

  describe('UserServiceError', () => {
    it('expõe code + statusCode', () => {
      const e = new UserServiceError('x', 'EMAIL_TAKEN', 409)
      expect(e.code).toBe('EMAIL_TAKEN')
      expect(e.statusCode).toBe(409)
      expect(e.name).toBe('UserServiceError')
    })
  })
})
