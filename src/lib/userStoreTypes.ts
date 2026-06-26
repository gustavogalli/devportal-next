// Tipos + interface da UserStore — compartilhados entre a implementação real
// de produção (`usersStore.ts` — Drizzle MySQL na Cloud SQL HML) e quaisquer
// fake stores usados em testes unitários (definidos inline no test file).
//
// HML é dado real (sem mock em prod). A interface UserStore é a única
// abstração entre o domain code (userService.ts) e a camada de persistência.

export type User = {
  id: string
  email: string
  /**
   * uid numérico interno (chave primária da tabela de usuários). Opcional:
   * presente quando lido do store real; fakes de teste podem omitir.
   */
  uid?: number
  /**
   * Nome de usuário real (coluna `name`). Opcional pelo mesmo motivo do `uid`.
   * Usado no shape público de sessão (não como identidade do BFF — esse é o `id`).
   */
  username?: string
  emailVerified: Date | null
  passwordHash: string
  firstName: string | null
  lastName: string | null
  roles: string[]
  status: 'pending' | 'active' | 'blocked'
  createdAt: Date
  updatedAt: Date
}

export type NewUser = {
  id?: string
  email: string
  /** Nome de usuário (coluna `name`). Resolvível no login por identificador. */
  username?: string
  emailVerified?: Date | null
  passwordHash: string
  firstName?: string | null
  lastName?: string | null
  roles?: string[]
  status?: 'pending' | 'active' | 'blocked'
  createdAt?: Date
  updatedAt?: Date
}

export interface UserStore {
  findByEmail(email: string): Promise<User | null>
  /**
   * Busca por nome de usuário (case-insensitive). Usado no login e na
   * recuperação de senha quando o identificador informado não é um email.
   */
  findByUsername(username: string): Promise<User | null>
  findById(id: string): Promise<User | null>
  create(input: NewUser): Promise<User>
  updatePassword(userId: string, passwordHash: string): Promise<void>
  markEmailVerified(userId: string): Promise<void>
  updateStatus(userId: string, status: 'pending' | 'active' | 'blocked'): Promise<void>
  /**
   * Wave 11.1.1 — Lista users pending+emailVerified para fila de admin approval.
   * Retorna users com status='pending' AND emailVerified IS NOT NULL.
   * Ordenado por created ASC (mais antigos primeiro — FIFO de aprovação).
   * `limit` para paginação; default 100.
   */
  listPendingApproval(limit?: number): Promise<User[]>

  /**
   * Inventário de developers (Fase 7 #10 DEVELOPER-INVENTORY): users com uid>0
   * ordenados por uid ASC, até `limit` (default 500). Leitura — usado pela visão
   * de inventário de plataforma.
   */
  listAll(limit?: number): Promise<User[]>

  /**
   * Wave 11.1.1 F2 review fix — Atomic compare-and-swap status transition.
   * Equivalente a `UPDATE users SET status=? WHERE id=? AND status=?` retornando
   * affectedRows. Retorna true se a transição ocorreu (1 row), false se outro
   * processo já fez transição (0 rows — race lost).
   *
   * Crítico para approve flow: 2 admins clicando "Aprovar" simultaneamente —
   * apenas o primeiro retorna true; segundo retorna false e route handler
   * mapeia para INVALID_STATE.
   */
  tryTransitionStatus(
    userId: string,
    from: 'pending' | 'active' | 'blocked',
    to: 'pending' | 'active' | 'blocked',
  ): Promise<boolean>
}

export type UserStoreErrorCode = 'EMAIL_TAKEN' | 'NOT_FOUND' | 'INVALID'

export class UserStoreError extends Error {
  override readonly name = 'UserStoreError'
  constructor(
    message: string,
    public readonly code: UserStoreErrorCode,
  ) {
    super(message)
  }
}
