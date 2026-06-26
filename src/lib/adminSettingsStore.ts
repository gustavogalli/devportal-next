import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/db'
import { adminSettings } from '@/db/admin_settings_schema'

// Persistência durável (Cloud SQL HML) dos account-settings de aprovação da
// tela de admin. Espelha o store de API Docs: interface + impl in-memory (teste
// e degradação) + impl MySQL (Drizzle). A criação real da tabela é idempotente
// (`ensureSchema` → CREATE TABLE IF NOT EXISTS) e gated por DATABASE_URL.

/** Modos de registro suportados (paridade com o user.settings do portal). */
export const REGISTRATION_MODES = ['admin_only', 'visitors', 'visitors_admin_approval'] as const
export type RegistrationMode = (typeof REGISTRATION_MODES)[number]

export type AccountApprovalSettings = {
  registrationMode: RegistrationMode
  verifyMail: boolean
  notifyRegisterAdminCreated: boolean
}

export const accountApprovalSettingsSchema = z.object({
  registrationMode: z.enum(REGISTRATION_MODES).default('admin_only'),
  verifyMail: z.boolean().default(true),
  notifyRegisterAdminCreated: z.boolean().default(true),
})

/** Defaults seguros: só admin cria conta, exige verificação de e-mail. */
export function defaultAccountApprovalSettings(): AccountApprovalSettings {
  return accountApprovalSettingsSchema.parse({})
}

export class AdminSettingsStoreError extends Error {
  readonly statusCode: number
  readonly details?: Record<string, string>
  constructor(message: string, statusCode: number, details?: Record<string, string>) {
    super(message)
    this.name = 'AdminSettingsStoreError'
    this.statusCode = statusCode
    this.details = details
  }
}

export interface AdminSettingsStore {
  ensureSchema(): Promise<void>
  load(): Promise<AccountApprovalSettings>
  save(input: unknown, actorId: string): Promise<AccountApprovalSettings>
}

/** Valida o payload de save → 422 com erros de campo se inválido. */
function parseSettings(input: unknown): AccountApprovalSettings {
  const result = accountApprovalSettingsSchema.safeParse(input)
  if (!result.success) {
    const details: Record<string, string> = {}
    for (const issue of result.error.issues) {
      const field = issue.path.length > 0 ? String(issue.path[0]) : '_form'
      details[field] = issue.message.slice(0, 200)
    }
    throw new AdminSettingsStoreError('Account-settings inválidos.', 422, details)
  }
  return result.data
}

export class InMemoryAdminSettingsStore implements AdminSettingsStore {
  private current: AccountApprovalSettings

  constructor(seed: AccountApprovalSettings = defaultAccountApprovalSettings()) {
    this.current = seed
  }

  async ensureSchema(): Promise<void> {
    // In-memory não tem schema.
  }

  async load(): Promise<AccountApprovalSettings> {
    return { ...this.current }
  }

  async save(input: unknown, _actorId: string): Promise<AccountApprovalSettings> {
    void _actorId
    this.current = parseSettings(input)
    return { ...this.current }
  }
}

const SINGLETON_ID = 1

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/admin_settings/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

export class MysqlAdminSettingsStore implements AdminSettingsStore {
  async ensureSchema(): Promise<void> {
    // Idempotente — só cria a tabela se ainda não existe. Aplicação real no
    // Cloud SQL HML é gated (roda apenas com DATABASE_URL configurado).
    await getDb().execute(sql`
      CREATE TABLE IF NOT EXISTS admin_settings (
        id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
        registration_mode VARCHAR(32) NOT NULL,
        verify_mail TINYINT NOT NULL,
        notify_register_admin_created TINYINT NOT NULL,
        updated_at DATETIME NOT NULL,
        updated_by VARCHAR(128) NOT NULL
      )
    `)
  }

  async load(): Promise<AccountApprovalSettings> {
    try {
      const rows = await getDb().select().from(adminSettings).limit(1)
      const row = rows[0]
      if (!row) return defaultAccountApprovalSettings()
      return accountApprovalSettingsSchema.parse({
        registrationMode: row.registrationMode,
        verifyMail: row.verifyMail === 1,
        notifyRegisterAdminCreated: row.notifyRegisterAdminCreated === 1,
      })
    } catch (err) {
      if (isMissingTable(err)) return defaultAccountApprovalSettings()
      throw err
    }
  }

  async save(input: unknown, actorId: string): Promise<AccountApprovalSettings> {
    const settings = parseSettings(input)
    await this.ensureSchema()
    const now = new Date()
    const values = {
      id: SINGLETON_ID,
      registrationMode: settings.registrationMode,
      verifyMail: settings.verifyMail ? 1 : 0,
      notifyRegisterAdminCreated: settings.notifyRegisterAdminCreated ? 1 : 0,
      updatedAt: now,
      updatedBy: actorId,
    }
    await getDb()
      .insert(adminSettings)
      .values(values)
      .onDuplicateKeyUpdate({
        set: {
          registrationMode: values.registrationMode,
          verifyMail: values.verifyMail,
          notifyRegisterAdminCreated: values.notifyRegisterAdminCreated,
          updatedAt: values.updatedAt,
          updatedBy: values.updatedBy,
        },
      })
    return settings
  }
}

let memoryStore: InMemoryAdminSettingsStore | undefined
let testStore: AdminSettingsStore | null = null

function getActiveStore(): AdminSettingsStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlAdminSettingsStore()
  // Sem DATABASE_URL: degrada para in-memory (dev/test) preservando estado.
  memoryStore ??= new InMemoryAdminSettingsStore()
  return memoryStore
}

export function __setAdminSettingsStoreForTests(store: AdminSettingsStore | null): void {
  testStore = store
  memoryStore = undefined
}

/** Lê os account-settings de aprovação. */
export async function loadAccountApprovalSettings(): Promise<AccountApprovalSettings> {
  return getActiveStore().load()
}

/** Persiste os account-settings de aprovação (valida + upsert singleton). */
export async function saveAccountApprovalSettings(
  input: unknown,
  actorId: string,
): Promise<AccountApprovalSettings> {
  return getActiveStore().save(input, actorId)
}
