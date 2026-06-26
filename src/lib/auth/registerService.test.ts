import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetEnvForTests } from '../env'
import { InMemoryMailer } from '../mailer/inMemory'
import { InMemoryTokenStore, hashToken } from '../tokens'
import {
  UserStoreError,
  type NewUser,
  type User,
  type UserStore,
} from '../userStoreTypes'
import { registerNewUser, VERIFY_TOKEN_TTL_MS } from './registerService'

// Fake UserStore inline (mesmo padrão do userService.test).
class FakeUserStore implements UserStore {
  private byId = new Map<string, User>()
  private byEmail = new Map<string, string>()

  async findByEmail(email: string): Promise<User | null> {
    const id = this.byEmail.get(email.toLowerCase())
    if (!id) return null
    return this.byId.get(id) ?? null
  }
  async findByUsername(): Promise<User | null> {
    return null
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
    const u: User = {
      id: input.id ?? crypto.randomUUID(),
      email: input.email,
      emailVerified: input.emailVerified ?? null,
      passwordHash: input.passwordHash,
      firstName: input.firstName ?? null,
      lastName: input.lastName ?? null,
      roles: input.roles ?? [],
      status: input.status ?? 'pending',
      createdAt: now,
      updatedAt: now,
    }
    this.byId.set(u.id, u)
    this.byEmail.set(emailLower, u.id)
    return u
  }
  async updatePassword(): Promise<void> {}
  async markEmailVerified(): Promise<void> {}
  async updateStatus(): Promise<void> {}
  async listPendingApproval(): Promise<User[]> {
    return []
  }
  async listAll(): Promise<User[]> {
    return [...this.byId.values()]
  }
  async tryTransitionStatus(): Promise<boolean> {
    return false
  }
}

const mutableEnv = process.env as Record<string, string | undefined>

describe('registerService (Wave 11.1.1)', () => {
  let userStore: FakeUserStore
  let tokenStore: InMemoryTokenStore
  let mailer: InMemoryMailer
  const now = new Date('2026-06-16T12:00:00Z')

  beforeEach(() => {
    userStore = new FakeUserStore()
    tokenStore = new InMemoryTokenStore()
    mailer = new InMemoryMailer({ defaultFrom: 'no-reply@dasa.com.br' })
    __resetEnvForTests()
    mutableEnv.NODE_ENV = 'test'
    mutableEnv.ARGON2_MEMORY_COST = '12'
    mutableEnv.ARGON2_TIME_COST = '2'
    mutableEnv.ARGON2_PARALLELISM = '1'
  })

  it('happy path — cria user pending + emite token + envia email', async () => {
    const result = await registerNewUser(
      {
        email: 'Alice@DASA.com.br',
        password: 'StrongPass123!',
        firstName: 'Alice',
      },
      {
        userStore,
        tokenStore,
        mailer,
        baseUrl: 'https://portal-desenvolvedor-01-hml.dasa.com.br',
        now: () => now,
      },
      'rid-1',
    )

    expect(result.user.email).toBe('alice@dasa.com.br')
    expect(result.user.status).toBe('pending')
    expect(result.user.emailVerified).toBe(false)
    expect(result.mailQueued).toBe(true)

    // Email enviado
    expect(mailer.outbox).toHaveLength(1)
    const msg = mailer.outbox[0]!
    expect(msg.to).toBe('alice@dasa.com.br')
    expect(msg.subject).toContain('Confirme')
    expect(msg.html).toContain('Alice')
    expect(msg.html).toMatch(
      /https:\/\/portal-desenvolvedor-01-hml\.dasa\.com\.br\/verify-email\?token=/,
    )
  })

  it('token URL no email pode ser usado em consumeToken (hash bate)', async () => {
    await registerNewUser(
      { email: 'a@b.co', password: 'StrongPass123!' },
      {
        userStore,
        tokenStore,
        mailer,
        baseUrl: 'https://x',
        now: () => now,
      },
      'rid-1',
    )
    const msg = mailer.outbox[0]!
    const match = msg.html.match(/token=([^"&]+)/)
    expect(match).not.toBeNull()
    const rawToken = decodeURIComponent(match![1]!)
    const found = await tokenStore.findValid({
      purpose: 'email_verify',
      tokenHash: hashToken(rawToken),
      now,
    })
    expect(found?.userId).toBeDefined()
  })

  it('TTL do token = 1h (OWASP)', async () => {
    await registerNewUser(
      { email: 'a@b.co', password: 'StrongPass123!' },
      {
        userStore,
        tokenStore,
        mailer,
        baseUrl: 'https://x',
        now: () => now,
      },
      'rid-1',
    )
    expect(VERIFY_TOKEN_TTL_MS).toBe(3_600_000)
  })

  it('mailer.send throws → mailQueued=false mas user fica criado (não rollback)', async () => {
    const failingMailer = {
      send: vi.fn().mockRejectedValue(new Error('SMTP down')),
    } as unknown as InMemoryMailer

    const r = await registerNewUser(
      { email: 'a@b.co', password: 'StrongPass123!' },
      {
        userStore,
        tokenStore,
        mailer: failingMailer,
        baseUrl: 'https://x',
        now: () => now,
      },
      'rid-1',
    )

    expect(r.mailQueued).toBe(false)
    // User foi criado (não rollback)
    expect(await userStore.findByEmail('a@b.co')).not.toBeNull()
    // Token foi gerado (não rollback) — admin pode reenviar
    expect(failingMailer.send).toHaveBeenCalledTimes(1)
  })

  it('email já cadastrado → UserServiceError EMAIL_TAKEN sem chamar mailer', async () => {
    await registerNewUser(
      { email: 'taken@b.co', password: 'StrongPass123!' },
      { userStore, tokenStore, mailer, baseUrl: 'https://x', now: () => now },
      'rid-1',
    )
    mailer.reset()

    await expect(
      registerNewUser(
        { email: 'taken@b.co', password: 'OtherPass123!' },
        { userStore, tokenStore, mailer, baseUrl: 'https://x', now: () => now },
        'rid-2',
      ),
    ).rejects.toMatchObject({ code: 'EMAIL_TAKEN', statusCode: 409 })
    expect(mailer.outbox).toHaveLength(0)
  })

  it('baseUrl com trailing slash é normalizado', async () => {
    await registerNewUser(
      { email: 'a@b.co', password: 'StrongPass123!' },
      {
        userStore,
        tokenStore,
        mailer,
        baseUrl: 'https://x/', // trailing slash
        now: () => now,
      },
      'rid-1',
    )
    expect(mailer.outbox[0]!.html).toContain('https://x/verify-email?token=')
    expect(mailer.outbox[0]!.html).not.toContain('https://x//verify-email')
  })

  it('token raw é URL-encoded no link (defensa contra chars especiais)', async () => {
    await registerNewUser(
      { email: 'a@b.co', password: 'StrongPass123!' },
      { userStore, tokenStore, mailer, baseUrl: 'https://x', now: () => now },
      'rid-1',
    )
    // base64url já usa apenas A-Z a-z 0-9 _ - mas encodeURIComponent garante.
    const url = mailer.outbox[0]!.html.match(/token=([^"&]+)/)?.[1]
    expect(url).toBeDefined()
    expect(url).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('firstName ausente → "Olá!" sem nome', async () => {
    await registerNewUser(
      { email: 'a@b.co', password: 'StrongPass123!' }, // sem firstName
      { userStore, tokenStore, mailer, baseUrl: 'https://x', now: () => now },
      'rid-1',
    )
    expect(mailer.outbox[0]!.html).toContain('Olá!')
  })
})
