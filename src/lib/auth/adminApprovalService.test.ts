import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetEnvForTests } from '../env'
import { InMemoryMailer } from '../mailer/inMemory'
import {
  UserStoreError,
  type NewUser,
  type User,
  type UserStore,
} from '../userStoreTypes'
import {
  AdminApprovalError,
  approveUser,
  blockUser,
  listPendingApprovalUsers,
  notifyAdminsNewPendingUser,
  unblockUser,
} from './adminApprovalService'

// FakeUserStore com listPendingApproval implementado (inline para tests).
class FakeUserStore implements UserStore {
  byId = new Map<string, User>()
  byEmail = new Map<string, string>()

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
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
    }
    this.byId.set(u.id, u)
    this.byEmail.set(emailLower, u.id)
    return u
  }
  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const u = this.byId.get(userId)
    if (!u) throw new UserStoreError('not found', 'NOT_FOUND')
    this.byId.set(userId, { ...u, passwordHash, updatedAt: new Date() })
  }
  async markEmailVerified(userId: string): Promise<void> {
    const u = this.byId.get(userId)
    if (!u) throw new UserStoreError('not found', 'NOT_FOUND')
    this.byId.set(userId, { ...u, emailVerified: new Date(), updatedAt: new Date() })
  }
  async updateStatus(userId: string, status: User['status']): Promise<void> {
    const u = this.byId.get(userId)
    if (!u) throw new UserStoreError('not found', 'NOT_FOUND')
    this.byId.set(userId, { ...u, status, updatedAt: new Date() })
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

describe('adminApprovalService (Wave 11.1.1 SubTask 4)', () => {
  let userStore: FakeUserStore
  let mailer: InMemoryMailer
  const adminId = 'admin-1'
  const baseUrl = 'https://portal-desenvolvedor-01-hml.dasa.com.br'

  beforeEach(() => {
    userStore = new FakeUserStore()
    mailer = new InMemoryMailer({ defaultFrom: 'no-reply@dasa.com.br' })
    __resetEnvForTests()
    mutableEnv.NODE_ENV = 'test'
  })

  // ===== listPendingApprovalUsers =====
  describe('listPendingApprovalUsers()', () => {
    it('retorna users pending+emailVerified ordenados por createdAt ASC (FIFO)', async () => {
      const dt = (offset: number) => new Date(Date.parse('2026-06-16T12:00:00Z') + offset)
      await userStore.create({
        email: 'a@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: dt(1000),
        createdAt: dt(2000),
      })
      await userStore.create({
        email: 'b@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: dt(500),
        createdAt: dt(1000), // mais antigo
      })
      const r = await listPendingApprovalUsers({ userStore })
      expect(r.length).toBe(2)
      expect(r[0]!.email).toBe('b@x.co') // FIFO
      expect(r[1]!.email).toBe('a@x.co')
    })

    it('exclui users com emailVerified=null (ainda não confirmaram)', async () => {
      await userStore.create({
        email: 'a@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: null,
      })
      const r = await listPendingApprovalUsers({ userStore })
      expect(r).toHaveLength(0)
    })

    it('exclui users active e blocked', async () => {
      await userStore.create({
        email: 'a@x.co',
        passwordHash: 'h',
        status: 'active',
        emailVerified: new Date(),
      })
      await userStore.create({
        email: 'b@x.co',
        passwordHash: 'h',
        status: 'blocked',
        emailVerified: new Date(),
      })
      const r = await listPendingApprovalUsers({ userStore })
      expect(r).toHaveLength(0)
    })

    it('respeita limit (paginação)', async () => {
      for (let i = 0; i < 5; i++) {
        await userStore.create({
          email: `${i}@x.co`,
          passwordHash: 'h',
          status: 'pending',
          emailVerified: new Date(),
        })
      }
      const r = await listPendingApprovalUsers({ userStore, limit: 3 })
      expect(r).toHaveLength(3)
    })
  })

  // ===== approveUser =====
  describe('approveUser()', () => {
    let userId: string
    beforeEach(async () => {
      const u = await userStore.create({
        email: 'pending@x.co',
        passwordHash: 'h',
        firstName: 'Pending',
        status: 'pending',
        emailVerified: new Date(),
      })
      userId = u.id
    })

    it('happy path — pending+emailVerified → active + welcome email enviado', async () => {
      const r = await approveUser(userId, {
        userStore,
        mailer,
        baseUrl,
        adminId,
        requestId: 'rid-1',
      })
      expect(r.user.status).toBe('active')
      expect(r.mailQueued).toBe(true)
      expect(mailer.outbox).toHaveLength(1)
      const msg = mailer.outbox[0]!
      expect(msg.to).toBe('pending@x.co')
      expect(msg.subject).toMatch(/aprovada/i)
      expect(msg.html).toContain('Pending')
      expect(msg.html).toContain('https://portal-desenvolvedor-01-hml.dasa.com.br/signin')
    })

    it('rejeita aprovar user que ainda NÃO verificou email (emailVerified=null)', async () => {
      const u = await userStore.create({
        email: 'unverified@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: null,
      })
      await expect(
        approveUser(u.id, {
          userStore,
          mailer,
          baseUrl,
          adminId,
          requestId: 'rid-2',
        }),
      ).rejects.toMatchObject({
        name: 'AdminApprovalError',
        code: 'EMAIL_NOT_VERIFIED',
      })
      // Status não mudou
      const after = await userStore.findById(u.id)
      expect(after?.status).toBe('pending')
      expect(mailer.outbox).toHaveLength(0)
    })

    it('rejeita aprovar user já active (idempotência via erro INVALID_STATE)', async () => {
      await userStore.updateStatus(userId, 'active')
      await expect(
        approveUser(userId, {
          userStore,
          mailer,
          baseUrl,
          adminId,
          requestId: 'rid-3',
        }),
      ).rejects.toMatchObject({ code: 'INVALID_STATE' })
      expect(mailer.outbox).toHaveLength(0)
    })

    it('rejeita aprovar user blocked', async () => {
      await userStore.updateStatus(userId, 'blocked')
      await expect(
        approveUser(userId, {
          userStore,
          mailer,
          baseUrl,
          adminId,
          requestId: 'rid-4',
        }),
      ).rejects.toMatchObject({ code: 'INVALID_STATE' })
      expect(mailer.outbox).toHaveLength(0)
    })

    it('rejeita aprovar user inexistente', async () => {
      await expect(
        approveUser('inexistente', {
          userStore,
          mailer,
          baseUrl,
          adminId,
          requestId: 'rid-5',
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    })

    it('mailer.send throws → mailQueued=false MAS user fica active (não rollback)', async () => {
      const failingMailer = {
        send: vi.fn().mockRejectedValue(new Error('SMTP down')),
      } as unknown as InMemoryMailer
      const r = await approveUser(userId, {
        userStore,
        mailer: failingMailer,
        baseUrl,
        adminId,
        requestId: 'rid-6',
      })
      expect(r.user.status).toBe('active')
      expect(r.mailQueued).toBe(false)
      const after = await userStore.findById(userId)
      expect(after?.status).toBe('active')
    })

    it('audit log inclui adminId, action=update, userId, requestId', async () => {
      const logs: string[] = []
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation((msg: string) => {
        logs.push(msg)
      })
      await approveUser(userId, {
        userStore,
        mailer,
        baseUrl,
        adminId,
        requestId: 'rid-audit-1',
      })
      consoleSpy.mockRestore()
      const auditLine = logs.find((l) => l.includes('admin/users/approve'))
      expect(auditLine).toBeDefined()
      expect(auditLine).toContain('rid-audit-1')
      expect(auditLine).toContain('update')
    })

    it('approval com firstName=null usa fallback "Olá!" no welcome email', async () => {
      await userStore.create({
        email: 'noname@x.co',
        passwordHash: 'h',
        firstName: null,
        status: 'pending',
        emailVerified: new Date(),
      })
      const noNameUser = await userStore.findByEmail('noname@x.co')
      await approveUser(noNameUser!.id, {
        userStore,
        mailer,
        baseUrl,
        adminId,
        requestId: 'rid-7',
      })
      expect(mailer.outbox[0]!.html).toContain('Olá!')
    })
  })

  // ===== F2 race condition tests =====
  describe('approveUser — F2 race condition (atomic transition)', () => {
    it('2 admins approve simultâneo → APENAS 1 sucede, outro INVALID_STATE', async () => {
      const u = await userStore.create({
        email: 'racy@x.co',
        passwordHash: 'h',
        firstName: 'R',
        status: 'pending',
        emailVerified: new Date(),
      })
      const [a, b] = await Promise.allSettled([
        approveUser(u.id, {
          userStore,
          mailer,
          baseUrl,
          adminId: 'admin-1',
          requestId: 'rid-race-1',
        }),
        approveUser(u.id, {
          userStore,
          mailer,
          baseUrl,
          adminId: 'admin-2',
          requestId: 'rid-race-2',
        }),
      ])
      const fulfilled = [a, b].filter((x) => x.status === 'fulfilled')
      const rejected = [a, b].filter((x) => x.status === 'rejected')
      expect(fulfilled).toHaveLength(1)
      expect(rejected).toHaveLength(1)
      expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
        name: 'AdminApprovalError',
        code: 'INVALID_STATE',
      })
      // Welcome email enviado apenas UMA vez (não duplicado)
      expect(mailer.outbox.filter((m) => m.to === 'racy@x.co')).toHaveLength(1)
    })
  })

  // ===== blockUser =====
  describe('blockUser()', () => {
    it('bloqueia user active → status=blocked', async () => {
      const u = await userStore.create({
        email: 'a@x.co',
        passwordHash: 'h',
        status: 'active',
        emailVerified: new Date(),
      })
      const r = await blockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-b1',
        reason: 'Violação ToS',
      })
      expect(r.user.status).toBe('blocked')
    })

    it('bloqueia user pending+emailVerified (preventivo antes de aprovar)', async () => {
      const u = await userStore.create({
        email: 'b@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: new Date(),
      })
      const r = await blockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-b2',
        reason: 'spam',
      })
      expect(r.user.status).toBe('blocked')
    })

    it('F1 review fix — REJEITA bloquear user pending+emailVerified=null', async () => {
      // Bypass do approval flow: se permitido, admin pode block+unblock e user
      // vira active sem nunca verificar email. Recusar é a regra correta.
      const u = await userStore.create({
        email: 'unverified@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: null, // NÃO verificou
      })
      await expect(
        blockUser(u.id, {
          userStore,
          adminId,
          requestId: 'rid-b2b',
          reason: 'preventive',
        }),
      ).rejects.toMatchObject({ code: 'INVALID_STATE' })
      // Estado não mudou
      expect((await userStore.findById(u.id))?.status).toBe('pending')
    })

    it('F4 review fix — strip CR/LF/control chars do reason (CWE-117 log injection)', async () => {
      const u = await userStore.create({
        email: 'a@x.co',
        passwordHash: 'h',
        status: 'active',
        emailVerified: new Date(),
      })
      const logs: string[] = []
      const consoleSpy = vi
        .spyOn(console, 'info')
        .mockImplementation((m: string) => {
          logs.push(m)
        })
      await blockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-strip',
        reason: 'legit\r\n{"audit":"forged"}\t\x00null',
      })
      consoleSpy.mockRestore()
      const auditLine = logs.find((l) => l.includes('admin/users/block'))
      expect(auditLine).toBeDefined()
      // JSON-stringify escapa control chars como \r, \n,   etc. Após sanitize,
      // esses escapes NÃO devem aparecer no audit line.
      expect(auditLine).not.toMatch(/\\r|\\n|\\t|\\u0000/)
      // O reason deve começar com "legit" + espaços (em vez de control chars)
      expect(auditLine).toMatch(/"reason":"legit\s+/)
    })

    it('idempotente — bloquear user já blocked não dispara erro', async () => {
      const u = await userStore.create({
        email: 'c@x.co',
        passwordHash: 'h',
        status: 'blocked',
        emailVerified: new Date(),
      })
      const r = await blockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-b3',
        reason: 're-block',
      })
      expect(r.user.status).toBe('blocked')
    })

    it('rejeita bloquear user inexistente', async () => {
      await expect(
        blockUser('nope', { userStore, adminId, requestId: 'rid-b4', reason: 'x' }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    })

    it('audit log inclui reason (truncada se muito longa)', async () => {
      const u = await userStore.create({
        email: 'd@x.co',
        passwordHash: 'h',
        status: 'active',
        emailVerified: new Date(),
      })
      const logs: string[] = []
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation((m: string) => {
        logs.push(m)
      })
      await blockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-b5',
        reason: 'x'.repeat(500), // muito longa
      })
      consoleSpy.mockRestore()
      const auditLine = logs.find((l) => l.includes('admin/users/block'))
      expect(auditLine).toBeDefined()
      // Reason truncada a 200 chars (defesa CWE-209)
      const match = auditLine!.match(/"reason":"(x+)"/)
      expect(match).toBeTruthy()
      expect(match![1]!.length).toBeLessThanOrEqual(200)
    })

    it('reason vazia/null é aceita (motivo opcional)', async () => {
      const u = await userStore.create({
        email: 'e@x.co',
        passwordHash: 'h',
        status: 'active',
        emailVerified: new Date(),
      })
      await expect(
        blockUser(u.id, { userStore, adminId, requestId: 'rid-b6' }),
      ).resolves.toBeTruthy()
    })
  })

  // ===== unblockUser =====
  describe('unblockUser()', () => {
    it('desbloqueia user blocked com emailVerified → status=active (ja foi aprovado)', async () => {
      const u = await userStore.create({
        email: 'a@x.co',
        passwordHash: 'h',
        status: 'blocked',
        emailVerified: new Date(),
      })
      const r = await unblockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-u1',
      })
      // Caso default: blocked com email verificado → active
      expect(r.user.status).toBe('active')
    })

    it('F1 review fix — unblock previousStatus="pending" volta para pending (não vira active automaticamente)', async () => {
      // Cenário: user era pending+emailVerified=Date (aguardando aprovação),
      // admin bloqueou preventivamente (block route REJEITA isso agora — ver
      // F1 fix —, mas via SQL direto ou migração legacy pode haver users assim).
      // unblock deve voltar a 'pending' (NÃO active), forçando re-aprovação.
      const u = await userStore.create({
        email: 'b@x.co',
        passwordHash: 'h',
        status: 'blocked',
        emailVerified: new Date(),
      })
      const r = await unblockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-u-prev-pending',
        previousStatus: 'pending',
      })
      expect(r.user.status).toBe('pending')
    })

    it('F1 review fix — unblock previousStatus="active" volta active (caso comum)', async () => {
      const u = await userStore.create({
        email: 'c@x.co',
        passwordHash: 'h',
        status: 'blocked',
        emailVerified: new Date(),
      })
      const r = await unblockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-u-prev-active',
        previousStatus: 'active',
      })
      expect(r.user.status).toBe('active')
    })

    it('F1 review fix — unblock previousStatus="blocked" é proibido (cycle)', async () => {
      const u = await userStore.create({
        email: 'd@x.co',
        passwordHash: 'h',
        status: 'blocked',
        emailVerified: new Date(),
      })
      await expect(
        unblockUser(u.id, {
          userStore,
          adminId,
          requestId: 'rid-u-prev-blocked',
          // Cast intencional para testar runtime defense (TypeScript já barra
          // 'blocked' no type, mas adversarial review verifica runtime check).
          previousStatus: 'blocked' as unknown as 'pending' | 'active',
        }),
      ).rejects.toThrow()
    })

    it('F1 review fix — unblock SEM previousStatus + emailVerified=null → volta para pending', async () => {
      // Defesa default: se o user nunca verificou email mas estava blocked,
      // unblock o coloca em pending (precisará verificar email + admin approve).
      const u = await userStore.create({
        email: 'e@x.co',
        passwordHash: 'h',
        status: 'blocked',
        emailVerified: null, // nunca verificou
      })
      const r = await unblockUser(u.id, {
        userStore,
        adminId,
        requestId: 'rid-u-default-unverified',
      })
      expect(r.user.status).toBe('pending')
    })

    it('rejeita unblock de user pending (estado inválido)', async () => {
      const u = await userStore.create({
        email: 'b@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: new Date(),
      })
      await expect(
        unblockUser(u.id, { userStore, adminId, requestId: 'rid-u2' }),
      ).rejects.toMatchObject({ code: 'INVALID_STATE' })
    })

    it('rejeita unblock de user active', async () => {
      const u = await userStore.create({
        email: 'c@x.co',
        passwordHash: 'h',
        status: 'active',
        emailVerified: new Date(),
      })
      await expect(
        unblockUser(u.id, { userStore, adminId, requestId: 'rid-u3' }),
      ).rejects.toMatchObject({ code: 'INVALID_STATE' })
    })

    it('rejeita unblock de user inexistente', async () => {
      await expect(
        unblockUser('nope', { userStore, adminId, requestId: 'rid-u4' }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    })

    it('unblock NÃO envia welcome email (já foi enviado no approve original)', async () => {
      const u = await userStore.create({
        email: 'd@x.co',
        passwordHash: 'h',
        status: 'blocked',
        emailVerified: new Date(),
      })
      await unblockUser(u.id, { userStore, adminId, requestId: 'rid-u5' })
      expect(mailer.outbox).toHaveLength(0)
    })
  })

  // ===== notifyAdminsNewPendingUser =====
  describe('notifyAdminsNewPendingUser()', () => {
    it('envia email para CADA admin na lista de adminEmails', async () => {
      const u = await userStore.create({
        email: 'pending@x.co',
        passwordHash: 'h',
        firstName: 'P',
        lastName: 'User',
        status: 'pending',
        emailVerified: new Date(),
      })
      await notifyAdminsNewPendingUser({
        user: u,
        adminEmails: ['admin1@dasa.com.br', 'admin2@dasa.com.br'],
        mailer,
        baseUrl,
        requestId: 'rid-n1',
      })
      expect(mailer.outbox).toHaveLength(2)
      expect(mailer.outbox.map((m) => m.to).sort()).toEqual([
        'admin1@dasa.com.br',
        'admin2@dasa.com.br',
      ])
      expect(mailer.outbox[0]!.html).toContain('pending@x.co')
      expect(mailer.outbox[0]!.html).toContain('P User')
      expect(mailer.outbox[0]!.html).toContain('/admin/users')
    })

    it('adminEmails vazio → não envia nada (não-erro)', async () => {
      const u = await userStore.create({
        email: 'p@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: new Date(),
      })
      await notifyAdminsNewPendingUser({
        user: u,
        adminEmails: [],
        mailer,
        baseUrl,
        requestId: 'rid-n2',
      })
      expect(mailer.outbox).toHaveLength(0)
    })

    it('falha de mailer em UM admin não impede envio aos demais', async () => {
      let callCount = 0
      const partialMailer = {
        send: vi.fn().mockImplementation(async () => {
          callCount += 1
          if (callCount === 1) throw new Error('SMTP fail 1st')
          return { messageId: 'ok', sentAt: new Date() }
        }),
      } as unknown as InMemoryMailer
      const u = await userStore.create({
        email: 'p@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: new Date(),
      })
      const r = await notifyAdminsNewPendingUser({
        user: u,
        adminEmails: ['a@x.co', 'b@x.co', 'c@x.co'],
        mailer: partialMailer,
        baseUrl,
        requestId: 'rid-n3',
      })
      expect(r.sent).toBe(2)
      expect(r.failed).toBe(1)
    })

    it('rejeita email admin inválido (defense — fail-loud)', async () => {
      const u = await userStore.create({
        email: 'p@x.co',
        passwordHash: 'h',
        status: 'pending',
        emailVerified: new Date(),
      })
      const r = await notifyAdminsNewPendingUser({
        user: u,
        adminEmails: ['not-an-email', 'valid@dasa.com.br'],
        mailer,
        baseUrl,
        requestId: 'rid-n4',
      })
      // Email inválido vira "failed"; válido vira "sent"
      expect(r.sent).toBe(1)
      expect(r.failed).toBe(1)
    })
  })

  // ===== AdminApprovalError =====
  describe('AdminApprovalError', () => {
    it('expõe name, code, message', () => {
      const e = new AdminApprovalError('x', 'NOT_FOUND')
      expect(e.name).toBe('AdminApprovalError')
      expect(e.code).toBe('NOT_FOUND')
      expect(e.message).toBe('x')
    })
  })
})
