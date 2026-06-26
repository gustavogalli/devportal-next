import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, asc, eq, gt, inArray, isNotNull, sql } from 'drizzle-orm'
import { getDb } from '@/db'
import { usersTable, usersFieldData, userRoles, devportalUserState } from '@/db/schema'
import { UserStoreError } from './userStoreTypes'
import type { UserStore, User, NewUser } from './userStoreTypes'

// =============================================================================
// IMPLEMENTAÇÃO REAL DE PRODUÇÃO — 100% Node + Drizzle ORM.
// =============================================================================
// Query/mutate da Cloud SQL HML MySQL (database `devportal`). As tables
// `users`, `users_field_data`, `user__roles` foram originalmente criadas pelo
// Drupal CMS (esquema legacy), mas o portal Next.js é o owner único dos writes
// — não há runtime Drupal, não há PHP. Apenas SQL via mysql2 + Drizzle.
//
// Estado do portal (pending/active/blocked + email_verified) vive na tabela
// Node-owned `devportal_user_state` (o schema Drupal só modela status 0/1).
// users_field_data.status é mantido sincronizado (active=1, pending/blocked=0)
// para compat de leitura. Usuários legados sem linha em devportal_user_state
// caem no fallback derivado do Drupal (status=1 → active+verified; 0 → blocked).
//
// Hashes de senha:
// - argon2id `$argon2id$...` — formato padrão para users novos (criados pelo BFF).
// - bcrypt `$2y$...` — users legacy. Re-hash lazy futuro.
// - phpass `$S$...` — não suportado (force password reset via UI).
// =============================================================================

const DEFAULT_LANGCODE = 'pt-br'

// Papéis que NUNCA são concedidos a partir de input não confiável no `create`
// (auto-registro). 'administrator' só é atribuído por um fluxo de admin dedicado.
const PRIVILEGED_ROLES = new Set(['administrator'])

function unixToDate(unix: number): Date {
  return new Date(unix * 1000)
}

function dateToUnix(date: Date): number {
  return Math.floor(date.getTime() / 1000)
}

function unixNow(): number {
  return Math.floor(Date.now() / 1000)
}

type PortalStatus = 'pending' | 'active' | 'blocked'

/** Estado do portal lido de devportal_user_state (ou null para usuário legado). */
type PortalStateRow = { portalStatus: string; emailVerifiedAt: number | null }

function isPortalStatus(v: string | null | undefined): v is PortalStatus {
  return v === 'pending' || v === 'active' || v === 'blocked'
}

/**
 * Sincronização do status do portal → coluna Drupal status (0/1).
 * Só 'active' é status=1; pending e blocked são status=0 (inativo no Drupal).
 */
function portalStatusToDrupalStatus(status: PortalStatus): 0 | 1 {
  return status === 'active' ? 1 : 0
}

/**
 * Resolve o estado efetivo do usuário combinando o estado Node-owned (quando
 * existe) com o fallback derivado do Drupal (usuários legados sem linha).
 */
function resolvePortalState(args: {
  drupalStatus: 0 | 1
  created: number
  state: PortalStateRow | null
}): { status: PortalStatus; emailVerified: Date | null } {
  const { drupalStatus, created, state } = args
  if (state && isPortalStatus(state.portalStatus)) {
    return {
      status: state.portalStatus,
      emailVerified:
        state.emailVerifiedAt != null ? unixToDate(state.emailVerifiedAt) : null,
    }
  }
  // Fallback legado: deriva do status Drupal (status=1 ⇒ active + verificado).
  return {
    status: drupalStatus === 1 ? 'active' : 'blocked',
    emailVerified: drupalStatus === 1 ? unixToDate(created) : null,
  }
}

/** Normaliza a row do LEFT JOIN com devportal_user_state (campos null ⇒ legado). */
function toStateRow(raw: {
  portalStatus: string | null
  emailVerifiedAt: number | null
} | null): PortalStateRow | null {
  if (!raw || raw.portalStatus == null) return null
  return { portalStatus: raw.portalStatus, emailVerifiedAt: raw.emailVerifiedAt }
}

/**
 * Mapeia row Drupal users_field_data + roles + estado do portal → User do BFF.
 */
function rowToUser(
  uidStr: string,
  uuid: string,
  row: typeof usersFieldData.$inferSelect,
  roles: string[],
  state: PortalStateRow | null = null,
): User {
  const drupalStatus: 0 | 1 = row.status === 1 ? 1 : 0
  const resolved = resolvePortalState({ drupalStatus, created: row.created, state })
  return {
    id: uuid, // BFF usa UUID Drupal como id externo
    uid: Number(uidStr),
    username: row.name,
    email: row.mail ?? '',
    emailVerified: resolved.emailVerified,
    passwordHash: row.pass ?? '',
    firstName: row.firstName ?? null,
    lastName: row.lastName ?? null,
    roles: roles.length > 0 ? roles : ['authenticated'],
    status: resolved.status,
    createdAt: unixToDate(row.created),
    updatedAt: row.changed != null ? unixToDate(row.changed) : unixToDate(row.created),
  }
}

async function loadRolesForUid(uid: number): Promise<string[]> {
  const db = getDb()
  const rows = await db
    .select({ role: userRoles.rolesTargetId })
    .from(userRoles)
    .where(
      and(
        eq(userRoles.entityId, uid),
        eq(userRoles.deleted, 0),
        eq(userRoles.bundle, 'user'),
      ),
    )
  // authenticated é implícito em Drupal — sempre adicionar.
  return ['authenticated', ...rows.map((r) => r.role)]
}

// Agrupa as linhas de user__roles por uid, sempre iniciando com 'authenticated'
// (implícito no Drupal). Função pura, exportada para teste do batch sem DB.
export function groupRolesByUid(
  uids: number[],
  rows: { entityId: number; role: string }[],
): Map<number, string[]> {
  const byUid = new Map<number, string[]>()
  for (const uid of uids) byUid.set(uid, ['authenticated'])
  for (const row of rows) {
    byUid.get(row.entityId)?.push(row.role)
  }
  return byUid
}

// Carrega os papéis de vários uids em UMA query (evita N+1 nas listagens).
async function loadRolesForUids(uids: number[]): Promise<Map<number, string[]>> {
  if (uids.length === 0) return new Map()
  const db = getDb()
  const rows = await db
    .select({ entityId: userRoles.entityId, role: userRoles.rolesTargetId })
    .from(userRoles)
    .where(
      and(
        inArray(userRoles.entityId, uids),
        eq(userRoles.deleted, 0),
        eq(userRoles.bundle, 'user'),
      ),
    )
  return groupRolesByUid(uids, rows)
}

// Colunas selecionadas para o LEFT JOIN do estado do portal.
const stateSelect = {
  portalStatus: devportalUserState.portalStatus,
  emailVerifiedAt: devportalUserState.emailVerifiedAt,
}

async function uidForUuid(uuid: string): Promise<number | null> {
  const db = getDb()
  const rows = await db
    .select({ uid: usersTable.uid })
    .from(usersTable)
    .where(eq(usersTable.uuid, uuid))
    .limit(1)
  return rows[0]?.uid ?? null
}

export const usersStore: UserStore = {
  async findByEmail(email: string): Promise<User | null> {
    const db = getDb()
    const normalizedEmail = email.toLowerCase()
    const rows = await db
      .select({
        uid: usersFieldData.uid,
        uuid: usersTable.uuid,
        data: usersFieldData,
        state: stateSelect,
      })
      .from(usersFieldData)
      .innerJoin(usersTable, eq(usersTable.uid, usersFieldData.uid))
      .leftJoin(devportalUserState, eq(devportalUserState.uid, usersFieldData.uid))
      .where(
        and(
          sql`LOWER(${usersFieldData.mail}) = ${normalizedEmail}`,
          eq(usersFieldData.defaultLangcode, 1),
        ),
      )
      .limit(1)

    const row = rows[0]
    if (!row) return null
    const roles = await loadRolesForUid(row.uid)
    return rowToUser(String(row.uid), row.uuid, row.data, roles, toStateRow(row.state))
  },

  async findByUsername(username: string): Promise<User | null> {
    const db = getDb()
    const normalized = username.toLowerCase()
    const rows = await db
      .select({
        uid: usersFieldData.uid,
        uuid: usersTable.uuid,
        data: usersFieldData,
        state: stateSelect,
      })
      .from(usersFieldData)
      .innerJoin(usersTable, eq(usersTable.uid, usersFieldData.uid))
      .leftJoin(devportalUserState, eq(devportalUserState.uid, usersFieldData.uid))
      .where(
        and(
          sql`LOWER(${usersFieldData.name}) = ${normalized}`,
          eq(usersFieldData.defaultLangcode, 1),
        ),
      )
      .limit(1)

    const row = rows[0]
    if (!row) return null
    const roles = await loadRolesForUid(row.uid)
    return rowToUser(String(row.uid), row.uuid, row.data, roles, toStateRow(row.state))
  },

  async findById(id: string): Promise<User | null> {
    // id = UUID Drupal
    const db = getDb()
    const rows = await db
      .select({
        uid: usersFieldData.uid,
        uuid: usersTable.uuid,
        data: usersFieldData,
        state: stateSelect,
      })
      .from(usersTable)
      .innerJoin(usersFieldData, eq(usersTable.uid, usersFieldData.uid))
      .leftJoin(devportalUserState, eq(devportalUserState.uid, usersFieldData.uid))
      .where(and(eq(usersTable.uuid, id), eq(usersFieldData.defaultLangcode, 1)))
      .limit(1)

    const row = rows[0]
    if (!row) return null
    const roles = await loadRolesForUid(row.uid)
    return rowToUser(String(row.uid), row.uuid, row.data, roles, toStateRow(row.state))
  },

  async listAll(limit = 500): Promise<User[]> {
    const db = getDb()
    const rows = await db
      .select({
        uid: usersFieldData.uid,
        uuid: usersTable.uuid,
        data: usersFieldData,
        state: stateSelect,
      })
      .from(usersFieldData)
      .innerJoin(usersTable, eq(usersTable.uid, usersFieldData.uid))
      .leftJoin(devportalUserState, eq(devportalUserState.uid, usersFieldData.uid))
      .where(and(gt(usersFieldData.uid, 0), eq(usersFieldData.defaultLangcode, 1)))
      .orderBy(asc(usersFieldData.uid))
      .limit(limit)
    const rolesByUid = await loadRolesForUids(rows.map((row) => row.uid))
    return rows.map((row) =>
      rowToUser(
        String(row.uid),
        row.uuid,
        row.data,
        rolesByUid.get(row.uid) ?? ['authenticated'],
        toStateRow(row.state),
      ),
    )
  },

  async create(input: NewUser): Promise<User> {
    const db = getDb()
    const email = input.email.toLowerCase()
    // Unicidade de email (Drupal `mail` não é UNIQUE; o portal exige).
    const existing = await this.findByEmail(email)
    if (existing) {
      throw new UserStoreError('Email já cadastrado.', 'EMAIL_TAKEN')
    }

    const now = unixNow()
    const uuid = input.id ?? randomUUID()
    const username = input.username ?? email
    const status: PortalStatus = input.status ?? 'pending'
    const drupalStatus = portalStatusToDrupalStatus(status)
    const emailVerifiedAt = input.emailVerified ? dateToUnix(input.emailVerified) : null

    await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(usersTable)
        .values({ uuid, langcode: DEFAULT_LANGCODE })
      const newUid = Number(inserted[0].insertId)

      await tx.insert(usersFieldData).values({
        uid: newUid,
        langcode: DEFAULT_LANGCODE,
        preferredLangcode: DEFAULT_LANGCODE,
        preferredAdminLangcode: null,
        name: username,
        pass: input.passwordHash,
        mail: email,
        timezone: null,
        status: drupalStatus,
        created: now,
        changed: now,
        access: 0,
        login: null,
        init: email,
        defaultLangcode: 1,
        firstName: input.firstName ?? null,
        lastName: input.lastName ?? null,
      })

      await tx.insert(devportalUserState).values({
        uid: newUid,
        portalStatus: status,
        emailVerifiedAt,
        created: now,
        updated: now,
      })

      // 'authenticated' é implícito no Drupal (não vai em user__roles). Papéis
      // privilegiados são descartados aqui (defesa: o auto-registro nunca
      // concede 'administrator' a partir de input não confiável).
      const extraRoles = (input.roles ?? []).filter(
        (r) => r !== 'authenticated' && !PRIVILEGED_ROLES.has(r),
      )
      for (const role of extraRoles) {
        await tx.insert(userRoles).values({
          bundle: 'user',
          deleted: 0,
          entityId: newUid,
          revisionId: newUid,
          langcode: DEFAULT_LANGCODE,
          delta: 0,
          rolesTargetId: role,
        })
      }
    })

    const created = await this.findById(uuid)
    if (!created) {
      throw new UserStoreError('Falha ao recarregar usuário recém-criado.', 'INVALID')
    }
    return created
  },

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const db = getDb()
    const uid = await uidForUuid(userId)
    if (uid == null) {
      throw new UserStoreError('Usuário não encontrado.', 'NOT_FOUND')
    }
    await db
      .update(usersFieldData)
      .set({ pass: passwordHash, changed: unixNow() })
      .where(
        and(eq(usersFieldData.uid, uid), eq(usersFieldData.defaultLangcode, 1)),
      )
  },

  async markEmailVerified(userId: string): Promise<void> {
    const db = getDb()
    const now = unixNow()
    const user = await this.findById(userId)
    if (!user || user.uid == null) {
      throw new UserStoreError('Usuário não encontrado.', 'NOT_FOUND')
    }
    // Upsert: cria a linha (com o status atual) se não existir; senão só marca
    // o email verificado. portal_status é preservado (segue 'pending').
    await db
      .insert(devportalUserState)
      .values({
        uid: user.uid,
        portalStatus: user.status,
        emailVerifiedAt: now,
        created: now,
        updated: now,
      })
      .onDuplicateKeyUpdate({ set: { emailVerifiedAt: now, updated: now } })
  },

  async updateStatus(userId: string, status: PortalStatus): Promise<void> {
    const db = getDb()
    const now = unixNow()
    const user = await this.findById(userId)
    if (!user || user.uid == null) {
      throw new UserStoreError('Usuário não encontrado.', 'NOT_FOUND')
    }
    const uid = user.uid
    const drupalStatus = portalStatusToDrupalStatus(status)
    const emailVerifiedAt = user.emailVerified ? dateToUnix(user.emailVerified) : null
    await db.transaction(async (tx) => {
      await tx
        .insert(devportalUserState)
        .values({
          uid,
          portalStatus: status,
          emailVerifiedAt,
          created: now,
          updated: now,
        })
        .onDuplicateKeyUpdate({ set: { portalStatus: status, updated: now } })
      await tx
        .update(usersFieldData)
        .set({ status: drupalStatus, changed: now })
        .where(
          and(eq(usersFieldData.uid, uid), eq(usersFieldData.defaultLangcode, 1)),
        )
    })
  },

  async listPendingApproval(limit = 100): Promise<User[]> {
    const db = getDb()
    const rows = await db
      .select({
        uid: usersFieldData.uid,
        uuid: usersTable.uuid,
        data: usersFieldData,
        state: stateSelect,
      })
      .from(devportalUserState)
      .innerJoin(
        usersFieldData,
        and(
          eq(usersFieldData.uid, devportalUserState.uid),
          eq(usersFieldData.defaultLangcode, 1),
        ),
      )
      .innerJoin(usersTable, eq(usersTable.uid, devportalUserState.uid))
      .where(
        and(
          eq(devportalUserState.portalStatus, 'pending'),
          isNotNull(devportalUserState.emailVerifiedAt),
        ),
      )
      .orderBy(asc(usersFieldData.created))
      .limit(limit)

    const rolesByUid = await loadRolesForUids(rows.map((row) => row.uid))
    return rows.map((row) =>
      rowToUser(
        String(row.uid),
        row.uuid,
        row.data,
        rolesByUid.get(row.uid) ?? ['authenticated'],
        toStateRow(row.state),
      ),
    )
  },

  async tryTransitionStatus(
    userId: string,
    from: PortalStatus,
    to: PortalStatus,
  ): Promise<boolean> {
    const db = getDb()
    const now = unixNow()
    const user = await this.findById(userId)
    if (!user || user.uid == null) return false
    const uid = user.uid
    const emailVerifiedAt = user.emailVerified ? dateToUnix(user.emailVerified) : null

    // Transação: materializa a linha (estado atual), faz o compare-and-swap
    // atômico e sincroniza users_field_data.status — tudo ou nada, sem janela
    // de divergência entre as duas tabelas se o segundo UPDATE falhar.
    return db.transaction(async (tx) => {
      // Materializa a linha para o CAS valer também sobre usuários legados que
      // ainda não têm linha de estado (no-op de portal_status se já existe).
      await tx
        .insert(devportalUserState)
        .values({ uid, portalStatus: user.status, emailVerifiedAt, created: now, updated: now })
        .onDuplicateKeyUpdate({ set: { updated: now } })

      // Compare-and-swap: só transiciona se o estado atual ainda é `from`.
      const res = await tx
        .update(devportalUserState)
        .set({ portalStatus: to, updated: now })
        .where(
          and(
            eq(devportalUserState.uid, uid),
            eq(devportalUserState.portalStatus, from),
          ),
        )
      const affected = res[0]?.affectedRows ?? 0
      if (affected < 1) return false

      // Sincroniza a coluna Drupal status com o novo estado (mesma transação).
      await tx
        .update(usersFieldData)
        .set({ status: portalStatusToDrupalStatus(to), changed: now })
        .where(and(eq(usersFieldData.uid, uid), eq(usersFieldData.defaultLangcode, 1)))
      return true
    })
  },
}

export {
  unixToDate,
  dateToUnix,
  rowToUser,
  loadRolesForUid,
  resolvePortalState,
  portalStatusToDrupalStatus,
  toStateRow,
  DEFAULT_LANGCODE,
}
