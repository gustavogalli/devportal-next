import 'server-only'
import { randomUUID } from 'crypto'
import { cache } from 'react'
import { asc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/db'
import { portalRoles } from '@/db/roles_schema'
import { PERMISSION_KEYS } from './permissions'

// Bloco 3 (papéis & permissões) — store Node-owned de definições de papéis.
// Mesmo padrão dos demais stores: interface + InMemory (dev/test/degradação) +
// Mysql (Drizzle) + ensureSchema idempotente (gated por DATABASE_URL).
//
// Papéis de SISTEMA (anonymous/authenticated/administrator) são semeados e não
// podem ser excluídos nem renomeados; o `administrator` mantém sempre TODAS as
// permissões (travado). Papéis custom têm CRUD completo.

export type Role = {
  id: string
  machineName: string
  label: string
  description: string
  permissions: string[]
  isSystem: boolean
  weight: number
  createdAt: string
  updatedAt: string
}

export const ADMINISTRATOR_MACHINE_NAME = 'administrator'

export class RoleStoreError extends Error {
  readonly statusCode: number
  readonly details?: Record<string, string>
  constructor(message: string, statusCode: number, details?: Record<string, string>) {
    super(message)
    this.name = 'RoleStoreError'
    this.statusCode = statusCode
    this.details = details
  }
}

const permissionsField = z
  .array(z.string())
  .max(200)
  .optional()
  .transform((arr) => (arr ? [...new Set(arr)] : undefined))

export const roleCreateSchema = z
  .object({
    label: z.string().trim().min(1, 'Nome obrigatório.').max(255),
    machineName: z.string().trim().max(128).optional(),
    description: z.string().trim().max(512).optional(),
    permissions: permissionsField,
    weight: z.number().int().min(-128).max(127).optional(),
  })
  .strict()

export const roleUpdateSchema = z
  .object({
    label: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().max(512).optional(),
    permissions: permissionsField,
    weight: z.number().int().min(-128).max(127).optional(),
  })
  .strict()

function zodToDetails(error: z.ZodError): Record<string, string> {
  const details: Record<string, string> = {}
  for (const issue of error.issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : '_form'
    details[field] = issue.message.slice(0, 200)
  }
  return details
}

function nowIso(): string {
  return new Date().toISOString()
}

export function roleMachineName(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 128)
}

/** Filtra as permissões para apenas as do catálogo (descarta chaves inválidas). */
function sanitizePermissions(perms: string[]): string[] {
  return perms.filter((p) => (PERMISSION_KEYS as readonly string[]).includes(p))
}

const SEED_TS = '2026-06-26T00:00:00.000Z'

function systemRoles(): Role[] {
  return [
    {
      id: 'role-anonymous',
      machineName: 'anonymous',
      label: 'Anônimo',
      description: 'Visitantes não autenticados.',
      permissions: [],
      isSystem: true,
      weight: -10,
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'role-authenticated',
      machineName: 'authenticated',
      label: 'Autenticado',
      description: 'Desenvolvedores logados no portal.',
      permissions: ['content.view'],
      isSystem: true,
      weight: 0,
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
    {
      id: 'role-administrator',
      machineName: ADMINISTRATOR_MACHINE_NAME,
      label: 'Administrador',
      description: 'Acesso total ao portal (todas as permissões).',
      permissions: [...PERMISSION_KEYS],
      isSystem: true,
      weight: 10,
      createdAt: SEED_TS,
      updatedAt: SEED_TS,
    },
  ]
}

export interface RoleStore {
  ensureSchema(): Promise<void>
  list(): Promise<Role[]>
  getById(id: string): Promise<Role | null>
  create(input: unknown): Promise<Role>
  update(id: string, patch: unknown): Promise<Role>
  remove(id: string): Promise<void>
}

// ---------- InMemory ----------

export class InMemoryRoleStore implements RoleStore {
  private roles: Map<string, Role>

  constructor(seed: Role[] = systemRoles()) {
    this.roles = new Map(seed.map((r) => [r.id, { ...r, permissions: [...r.permissions] }]))
  }

  async ensureSchema(): Promise<void> {
    // no-op (in-memory)
  }

  private machineNameExists(name: string, ignoreId?: string): boolean {
    return [...this.roles.values()].some((r) => r.machineName === name && r.id !== ignoreId)
  }

  private uniqueMachineName(base: string, ignoreId?: string): string {
    let name = base || 'papel'
    let n = 2
    while (this.machineNameExists(name, ignoreId)) {
      name = `${base}_${n}`
      n++
    }
    return name
  }

  async list(): Promise<Role[]> {
    return [...this.roles.values()]
      .sort((a, b) => a.weight - b.weight || a.label.localeCompare(b.label))
      .map((r) => ({ ...r, permissions: [...r.permissions] }))
  }

  async getById(id: string): Promise<Role | null> {
    const r = this.roles.get(id)
    return r ? { ...r, permissions: [...r.permissions] } : null
  }

  async create(input: unknown): Promise<Role> {
    const parsed = roleCreateSchema.safeParse(input)
    if (!parsed.success) {
      throw new RoleStoreError('Papel inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const ts = nowIso()
    const role: Role = {
      id: randomUUID(),
      machineName: this.uniqueMachineName(roleMachineName(data.machineName || data.label)),
      label: data.label,
      description: data.description ?? '',
      permissions: sanitizePermissions(data.permissions ?? []),
      isSystem: false,
      weight: data.weight ?? 0,
      createdAt: ts,
      updatedAt: ts,
    }
    this.roles.set(role.id, role)
    return { ...role, permissions: [...role.permissions] }
  }

  async update(id: string, patch: unknown): Promise<Role> {
    const current = this.roles.get(id)
    if (!current) throw new RoleStoreError('Papel não encontrado.', 404)
    const parsed = roleUpdateSchema.safeParse(patch)
    if (!parsed.success) {
      throw new RoleStoreError('Papel inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const next: Role = { ...current, permissions: [...current.permissions] }
    if (data.label !== undefined) next.label = data.label
    if (data.description !== undefined) next.description = data.description
    if (data.weight !== undefined) next.weight = data.weight
    if (data.permissions !== undefined) {
      // O administrador mantém SEMPRE todas as permissões (travado).
      next.permissions =
        current.machineName === ADMINISTRATOR_MACHINE_NAME
          ? [...PERMISSION_KEYS]
          : sanitizePermissions(data.permissions)
    }
    next.updatedAt = nowIso()
    this.roles.set(id, next)
    return { ...next, permissions: [...next.permissions] }
  }

  async remove(id: string): Promise<void> {
    const current = this.roles.get(id)
    if (!current) throw new RoleStoreError('Papel não encontrado.', 404)
    if (current.isSystem) {
      throw new RoleStoreError('Papéis do sistema não podem ser excluídos.', 422)
    }
    this.roles.delete(id)
  }
}

// ---------- Mysql ----------

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/portal_roles/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

function toIso(v: Date | string | null): string {
  if (v == null) return nowIso()
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString()
}

type RoleRow = typeof portalRoles.$inferSelect

function rowToRole(row: RoleRow): Role {
  let permissions: string[] = []
  try {
    const parsed = JSON.parse(row.permissionsJson) as unknown
    if (Array.isArray(parsed)) permissions = parsed.filter((p): p is string => typeof p === 'string')
  } catch {
    permissions = []
  }
  return {
    id: row.id,
    machineName: row.machineName,
    label: row.label,
    description: row.description,
    permissions: sanitizePermissions(permissions),
    isSystem: row.isSystem === 1,
    weight: row.weight,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  }
}

export class MysqlRoleStore implements RoleStore {
  async ensureSchema(): Promise<void> {
    await getDb().execute(sqlCreateTable)
    await this.ensureSystemRoles()
  }

  /** Semeia os papéis de sistema se ausentes (idempotente). */
  private async ensureSystemRoles(): Promise<void> {
    for (const role of systemRoles()) {
      const rows = await getDb()
        .select({ id: portalRoles.id })
        .from(portalRoles)
        .where(eq(portalRoles.machineName, role.machineName))
        .limit(1)
      if (rows.length === 0) {
        await getDb().insert(portalRoles).values({
          id: role.id,
          machineName: role.machineName,
          label: role.label,
          description: role.description,
          permissionsJson: JSON.stringify(role.permissions),
          isSystem: 1,
          weight: role.weight,
          createdAt: new Date(SEED_TS),
          updatedAt: new Date(SEED_TS),
        })
      }
    }
  }

  private async machineNameExists(name: string, ignoreId?: string): Promise<boolean> {
    const rows = await getDb()
      .select({ id: portalRoles.id })
      .from(portalRoles)
      .where(eq(portalRoles.machineName, name))
    return rows.some((r) => r.id !== ignoreId)
  }

  private async uniqueMachineName(base: string, ignoreId?: string): Promise<string> {
    let name = base || 'papel'
    let n = 2
    while (await this.machineNameExists(name, ignoreId)) {
      name = `${base}_${n}`
      n++
    }
    return name
  }

  async list(): Promise<Role[]> {
    try {
      await this.ensureSchema()
      const rows = await getDb()
        .select()
        .from(portalRoles)
        .orderBy(asc(portalRoles.weight), asc(portalRoles.label))
      return rows.map(rowToRole)
    } catch (err) {
      if (isMissingTable(err)) return []
      throw err
    }
  }

  async getById(id: string): Promise<Role | null> {
    try {
      const rows = await getDb().select().from(portalRoles).where(eq(portalRoles.id, id)).limit(1)
      return rows[0] ? rowToRole(rows[0]) : null
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  async create(input: unknown): Promise<Role> {
    const parsed = roleCreateSchema.safeParse(input)
    if (!parsed.success) {
      throw new RoleStoreError('Papel inválido.', 422, zodToDetails(parsed.error))
    }
    await this.ensureSchema()
    const data = parsed.data
    const now = new Date()
    const id = randomUUID()
    const base = roleMachineName(data.machineName || data.label)
    const permissions = sanitizePermissions(data.permissions ?? [])
    for (let attempt = 0; attempt < 5; attempt++) {
      const machineName = await this.uniqueMachineName(base)
      try {
        await getDb().insert(portalRoles).values({
          id,
          machineName,
          label: data.label,
          description: data.description ?? '',
          permissionsJson: JSON.stringify(permissions),
          isSystem: 0,
          weight: data.weight ?? 0,
          createdAt: now,
          updatedAt: now,
        })
        break
      } catch (err) {
        if (isDuplicateEntry(err) && attempt < 4) continue
        throw err
      }
    }
    const created = await this.getById(id)
    if (!created) throw new RoleStoreError('Falha ao criar papel.', 500)
    return created
  }

  async update(id: string, patch: unknown): Promise<Role> {
    const current = await this.getById(id)
    if (!current) throw new RoleStoreError('Papel não encontrado.', 404)
    const parsed = roleUpdateSchema.safeParse(patch)
    if (!parsed.success) {
      throw new RoleStoreError('Papel inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const set: Partial<RoleRow> = { updatedAt: new Date() }
    if (data.label !== undefined) set.label = data.label
    if (data.description !== undefined) set.description = data.description
    if (data.weight !== undefined) set.weight = data.weight
    if (data.permissions !== undefined) {
      const perms =
        current.machineName === ADMINISTRATOR_MACHINE_NAME
          ? [...PERMISSION_KEYS]
          : sanitizePermissions(data.permissions)
      set.permissionsJson = JSON.stringify(perms)
    }
    await getDb().update(portalRoles).set(set).where(eq(portalRoles.id, id))
    const updated = await this.getById(id)
    if (!updated) throw new RoleStoreError('Papel não encontrado.', 404)
    return updated
  }

  async remove(id: string): Promise<void> {
    const current = await this.getById(id)
    if (!current) throw new RoleStoreError('Papel não encontrado.', 404)
    if (current.isSystem) {
      throw new RoleStoreError('Papéis do sistema não podem ser excluídos.', 422)
    }
    await getDb().delete(portalRoles).where(eq(portalRoles.id, id))
  }
}

function isDuplicateEntry(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const errno = (err as { errno?: unknown })?.errno
  const message = err instanceof Error ? err.message : String(err)
  return code === 'ER_DUP_ENTRY' || errno === 1062 || /duplicate entry/i.test(message)
}

const sqlCreateTable = sql`
  CREATE TABLE IF NOT EXISTS portal_roles (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    machine_name VARCHAR(128) NOT NULL,
    label VARCHAR(255) NOT NULL,
    description VARCHAR(512) NOT NULL,
    permissions_json TEXT NOT NULL,
    is_system INT NOT NULL,
    weight INT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_role_machine (machine_name)
  )
`

let memoryStore: InMemoryRoleStore | undefined
let testStore: RoleStore | null = null

function getActiveStore(): RoleStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlRoleStore()
  memoryStore ??= new InMemoryRoleStore()
  return memoryStore
}

export function __setRoleStoreForTests(store: RoleStore | null): void {
  testStore = store
  memoryStore = undefined
}

// --- API pública ---

export const listRoles = cache((): Promise<Role[]> => getActiveStore().list())
export function getRoleById(id: string): Promise<Role | null> {
  return getActiveStore().getById(id)
}
export function createRole(input: unknown): Promise<Role> {
  return getActiveStore().create(input)
}
export function updateRole(id: string, patch: unknown): Promise<Role> {
  return getActiveStore().update(id, patch)
}
export function deleteRole(id: string): Promise<void> {
  return getActiveStore().remove(id)
}
