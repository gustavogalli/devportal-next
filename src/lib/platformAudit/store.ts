import { createHash } from 'node:crypto'
import { desc, eq, notInArray, sql } from 'drizzle-orm'
import { getDb } from '@/db'
import {
  platformActiveAlert,
  platformAuditEvent,
  platformCredentialSnapshot,
  platformVersionDiff,
} from '@/db/platform_audit_schema'

// Camada de armazenamento da auditoria de plataforma. Espelha o padrão do
// apiDocsStore: interface + impl in-memory (teste/degradação) + impl MySQL
// (Drizzle). `ensureSchema` cria as 4 tabelas idempotentemente; a aplicação
// real no Cloud SQL HML é gated por DATABASE_URL.

export type AuditSeverity = 'high' | 'medium' | 'low'

export type AuditEventInput = {
  source: string
  eventType: string
  severity: AuditSeverity
  subjectType: string
  subjectId: string
  checksum: string
  payload?: unknown
}
export type AuditEvent = AuditEventInput & { id: string; created: number }

export type ActiveAlertInput = {
  alertKey: string
  source: string
  severity: AuditSeverity
  type: string
  subjectType: string
  subjectId: string
  message: string
  payload?: unknown
}
export type ActiveAlert = Omit<ActiveAlertInput, 'payload'> & {
  id: string
  firstSeen: number
  lastSeen: number
  resolvedAt: number | null
  payload?: unknown
}

export type VersionDiffInput = {
  source: string
  apiSlug: string
  apiTitle: string
  version: string
  previousChecksum: string | null
  currentChecksum: string
  addedCount: number
  removedCount: number
  changedCount: number
  payload?: unknown
}
export type VersionDiff = VersionDiffInput & { id: string; created: number }

export type CredentialSnapshotInput = {
  consumerKeyHash: string
  payloadChecksum: string
  snapshotPayload?: unknown
  source: string
  appId: string
  appName: string
  developerId: string
  status: string
  expiresAt: number | null
}
export type CredentialSnapshot = CredentialSnapshotInput & {
  id: string
  created: number
  firstDetected: number
  lastDetected: number
}

export type AuditPayload = {
  status: 'configured'
  activeAlerts: ActiveAlert[]
  versionDiffs: VersionDiff[]
  credentialSnapshots: CredentialSnapshot[]
  recentEvents: AuditEvent[]
}

export interface PlatformAuditStore {
  ensureSchema(): Promise<{ created: boolean }>
  insertEvent(input: AuditEventInput): Promise<AuditEvent>
  /** Upsert por alertKey: preserva firstSeen, atualiza lastSeen e reabre (resolvedAt=null). */
  syncActiveAlert(input: ActiveAlertInput): Promise<ActiveAlert>
  /** Resolve (resolvedAt=now) os alertas ainda ativos cujo alertKey não está na lista. */
  resolveAlertsExcept(activeKeys: string[]): Promise<number>
  persistVersionDiff(input: VersionDiffInput): Promise<VersionDiff>
  /** Upsert por consumerKeyHash: preserva firstDetected, atualiza lastDetected. */
  persistCredentialSnapshot(input: CredentialSnapshotInput): Promise<CredentialSnapshot>
  readPayload(): Promise<AuditPayload>
}

/** Checksum estável (sha256 hex) de um valor serializável. */
export function stableChecksum(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex')
}

const RECENT_EVENTS_LIMIT = 50

type Clock = () => number
const defaultClock: Clock = () => Math.floor(Date.now() / 1000)

export class InMemoryPlatformAuditStore implements PlatformAuditStore {
  private readonly events: AuditEvent[] = []
  private readonly alerts = new Map<string, ActiveAlert>()
  private readonly diffs: VersionDiff[] = []
  private readonly snapshots = new Map<string, CredentialSnapshot>()
  private seq = 1
  private readonly now: Clock

  constructor(opts: { now?: Clock } = {}) {
    this.now = opts.now ?? defaultClock
  }

  private nextId(): string {
    return String(this.seq++)
  }

  async ensureSchema(): Promise<{ created: boolean }> {
    return { created: false }
  }

  async insertEvent(input: AuditEventInput): Promise<AuditEvent> {
    const event: AuditEvent = { ...input, id: this.nextId(), created: this.now() }
    this.events.push(event)
    return event
  }

  async syncActiveAlert(input: ActiveAlertInput): Promise<ActiveAlert> {
    const now = this.now()
    const existing = this.alerts.get(input.alertKey)
    const alert: ActiveAlert = existing
      ? { ...existing, ...input, lastSeen: now, resolvedAt: null }
      : { ...input, id: this.nextId(), firstSeen: now, lastSeen: now, resolvedAt: null }
    this.alerts.set(input.alertKey, alert)
    return alert
  }

  async resolveAlertsExcept(activeKeys: string[]): Promise<number> {
    const keep = new Set(activeKeys)
    const now = this.now()
    let resolved = 0
    for (const [key, alert] of this.alerts) {
      if (!keep.has(key) && alert.resolvedAt === null) {
        this.alerts.set(key, { ...alert, resolvedAt: now })
        resolved += 1
      }
    }
    return resolved
  }

  async persistVersionDiff(input: VersionDiffInput): Promise<VersionDiff> {
    const diff: VersionDiff = { ...input, id: this.nextId(), created: this.now() }
    this.diffs.push(diff)
    return diff
  }

  async persistCredentialSnapshot(input: CredentialSnapshotInput): Promise<CredentialSnapshot> {
    const now = this.now()
    const existing = this.snapshots.get(input.consumerKeyHash)
    const snapshot: CredentialSnapshot = existing
      ? { ...existing, ...input, lastDetected: now }
      : { ...input, id: this.nextId(), created: now, firstDetected: now, lastDetected: now }
    this.snapshots.set(input.consumerKeyHash, snapshot)
    return snapshot
  }

  async readPayload(): Promise<AuditPayload> {
    return {
      status: 'configured',
      activeAlerts: [...this.alerts.values()].filter((a) => a.resolvedAt === null),
      versionDiffs: [...this.diffs],
      credentialSnapshots: [...this.snapshots.values()],
      recentEvents: [...this.events].slice(-RECENT_EVENTS_LIMIT).reverse(),
    }
  }
}

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/dasa_platform_/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

/**
 * Extrai `affectedRows` do retorno de um UPDATE Drizzle/mysql2, robusto a ambos
 * os shapes: `[ResultSetHeader, FieldPacket[]]` (array) ou o header direto.
 */
function extractAffectedRows(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result
  const affected = (header as { affectedRows?: unknown })?.affectedRows
  return typeof affected === 'number' ? affected : 0
}

export class MysqlPlatformAuditStore implements PlatformAuditStore {
  private readonly now: Clock

  constructor(opts: { now?: Clock } = {}) {
    this.now = opts.now ?? defaultClock
  }

  async ensureSchema(): Promise<{ created: boolean }> {
    const db = getDb()
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS dasa_platform_audit_event (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        created INT UNSIGNED NOT NULL,
        source VARCHAR(64) NOT NULL,
        event_type VARCHAR(64) NOT NULL,
        severity VARCHAR(16) NOT NULL,
        subject_type VARCHAR(64) NOT NULL,
        subject_id VARCHAR(255) NOT NULL,
        checksum VARCHAR(64) NOT NULL,
        payload JSON NULL
      )
    `)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS dasa_platform_active_alert (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        alert_key VARCHAR(190) NOT NULL UNIQUE,
        first_seen INT UNSIGNED NOT NULL,
        last_seen INT UNSIGNED NOT NULL,
        resolved_at INT UNSIGNED NULL,
        source VARCHAR(64) NOT NULL,
        severity VARCHAR(16) NOT NULL,
        type VARCHAR(64) NOT NULL,
        subject_type VARCHAR(64) NOT NULL,
        subject_id VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        payload JSON NULL
      )
    `)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS dasa_platform_version_diff (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        created INT UNSIGNED NOT NULL,
        source VARCHAR(64) NOT NULL,
        api_slug VARCHAR(190) NOT NULL,
        api_title VARCHAR(255) NOT NULL,
        version VARCHAR(64) NOT NULL,
        previous_checksum VARCHAR(64) NULL,
        current_checksum VARCHAR(64) NOT NULL,
        added_count INT UNSIGNED NOT NULL,
        removed_count INT UNSIGNED NOT NULL,
        changed_count INT UNSIGNED NOT NULL,
        payload JSON NULL
      )
    `)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS dasa_platform_credential_snapshot (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        consumer_key_hash VARCHAR(64) NOT NULL UNIQUE,
        payload_checksum VARCHAR(64) NOT NULL,
        snapshot_payload JSON NULL,
        created INT UNSIGNED NOT NULL,
        first_detected INT UNSIGNED NOT NULL,
        last_detected INT UNSIGNED NOT NULL,
        source VARCHAR(64) NOT NULL,
        app_id VARCHAR(190) NOT NULL,
        app_name VARCHAR(255) NOT NULL,
        developer_id VARCHAR(190) NOT NULL,
        status VARCHAR(64) NOT NULL,
        expires_at BIGINT NULL
      )
    `)
    return { created: true }
  }

  async insertEvent(input: AuditEventInput): Promise<AuditEvent> {
    const created = this.now()
    const result = await getDb()
      .insert(platformAuditEvent)
      .values({
        created,
        source: input.source,
        eventType: input.eventType,
        severity: input.severity,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        checksum: input.checksum,
        payload: input.payload ?? null,
      })
    const insertId = (result as unknown as Array<{ insertId: number }>)[0]?.insertId
    return { ...input, id: String(insertId ?? 0), created }
  }

  async syncActiveAlert(input: ActiveAlertInput): Promise<ActiveAlert> {
    const now = this.now()
    await getDb()
      .insert(platformActiveAlert)
      .values({
        alertKey: input.alertKey,
        firstSeen: now,
        lastSeen: now,
        resolvedAt: null,
        source: input.source,
        severity: input.severity,
        type: input.type,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        message: input.message,
        payload: input.payload ?? null,
      })
      .onDuplicateKeyUpdate({
        set: {
          lastSeen: now,
          resolvedAt: null,
          severity: input.severity,
          message: input.message,
          payload: input.payload ?? null,
        },
      })
    const rows = await getDb()
      .select()
      .from(platformActiveAlert)
      .where(eq(platformActiveAlert.alertKey, input.alertKey))
      .limit(1)
    const row = rows[0]
    return {
      ...input,
      id: String(row?.id ?? 0),
      firstSeen: row?.firstSeen ?? now,
      lastSeen: row?.lastSeen ?? now,
      resolvedAt: row?.resolvedAt ?? null,
    }
  }

  async resolveAlertsExcept(activeKeys: string[]): Promise<number> {
    const now = this.now()
    const query = getDb()
      .update(platformActiveAlert)
      .set({ resolvedAt: now })
    const result =
      activeKeys.length === 0
        ? await query.where(sql`${platformActiveAlert.resolvedAt} IS NULL`)
        : await query.where(
            sql`${platformActiveAlert.resolvedAt} IS NULL AND ${notInArray(platformActiveAlert.alertKey, activeKeys)}`,
          )
    return extractAffectedRows(result)
  }

  async persistVersionDiff(input: VersionDiffInput): Promise<VersionDiff> {
    const created = this.now()
    const result = await getDb()
      .insert(platformVersionDiff)
      .values({
        created,
        source: input.source,
        apiSlug: input.apiSlug,
        apiTitle: input.apiTitle,
        version: input.version,
        previousChecksum: input.previousChecksum,
        currentChecksum: input.currentChecksum,
        addedCount: input.addedCount,
        removedCount: input.removedCount,
        changedCount: input.changedCount,
        payload: input.payload ?? null,
      })
    const insertId = (result as unknown as Array<{ insertId: number }>)[0]?.insertId
    return { ...input, id: String(insertId ?? 0), created }
  }

  async persistCredentialSnapshot(input: CredentialSnapshotInput): Promise<CredentialSnapshot> {
    const now = this.now()
    await getDb()
      .insert(platformCredentialSnapshot)
      .values({
        consumerKeyHash: input.consumerKeyHash,
        payloadChecksum: input.payloadChecksum,
        snapshotPayload: input.snapshotPayload ?? null,
        created: now,
        firstDetected: now,
        lastDetected: now,
        source: input.source,
        appId: input.appId,
        appName: input.appName,
        developerId: input.developerId,
        status: input.status,
        expiresAt: input.expiresAt,
      })
      .onDuplicateKeyUpdate({
        set: {
          lastDetected: now,
          payloadChecksum: input.payloadChecksum,
          snapshotPayload: input.snapshotPayload ?? null,
          status: input.status,
          expiresAt: input.expiresAt,
        },
      })
    const rows = await getDb()
      .select()
      .from(platformCredentialSnapshot)
      .where(eq(platformCredentialSnapshot.consumerKeyHash, input.consumerKeyHash))
      .limit(1)
    const row = rows[0]
    return {
      ...input,
      id: String(row?.id ?? 0),
      created: row?.created ?? now,
      firstDetected: row?.firstDetected ?? now,
      lastDetected: row?.lastDetected ?? now,
    }
  }

  async readPayload(): Promise<AuditPayload> {
    try {
      const db = getDb()
      const [alerts, diffs, snapshots, events] = await Promise.all([
        db.select().from(platformActiveAlert),
        db.select().from(platformVersionDiff),
        db.select().from(platformCredentialSnapshot),
        db.select().from(platformAuditEvent).orderBy(desc(platformAuditEvent.id)).limit(RECENT_EVENTS_LIMIT),
      ])
      return {
        status: 'configured',
        activeAlerts: alerts
          .filter((a) => a.resolvedAt === null)
          .map((a) => ({
            id: String(a.id),
            alertKey: a.alertKey,
            firstSeen: a.firstSeen,
            lastSeen: a.lastSeen,
            resolvedAt: a.resolvedAt ?? null,
            source: a.source,
            severity: a.severity as AuditSeverity,
            type: a.type,
            subjectType: a.subjectType,
            subjectId: a.subjectId,
            message: a.message,
            payload: a.payload ?? undefined,
          })),
        versionDiffs: diffs.map((d) => ({
          id: String(d.id),
          created: d.created,
          source: d.source,
          apiSlug: d.apiSlug,
          apiTitle: d.apiTitle,
          version: d.version,
          previousChecksum: d.previousChecksum ?? null,
          currentChecksum: d.currentChecksum,
          addedCount: d.addedCount,
          removedCount: d.removedCount,
          changedCount: d.changedCount,
          payload: d.payload ?? undefined,
        })),
        credentialSnapshots: snapshots.map((s) => ({
          id: String(s.id),
          consumerKeyHash: s.consumerKeyHash,
          payloadChecksum: s.payloadChecksum,
          snapshotPayload: s.snapshotPayload ?? undefined,
          created: s.created,
          firstDetected: s.firstDetected,
          lastDetected: s.lastDetected,
          source: s.source,
          appId: s.appId,
          appName: s.appName,
          developerId: s.developerId,
          status: s.status,
          expiresAt: s.expiresAt ?? null,
        })),
        recentEvents: events.map((e) => ({
          id: String(e.id),
          created: e.created,
          source: e.source,
          eventType: e.eventType,
          severity: e.severity as AuditSeverity,
          subjectType: e.subjectType,
          subjectId: e.subjectId,
          checksum: e.checksum,
          payload: e.payload ?? undefined,
        })),
      }
    } catch (err) {
      if (isMissingTable(err)) {
        return { status: 'configured', activeAlerts: [], versionDiffs: [], credentialSnapshots: [], recentEvents: [] }
      }
      throw err
    }
  }
}

let testStore: PlatformAuditStore | null = null

export function getPlatformAuditStore(): PlatformAuditStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlPlatformAuditStore()
  return new InMemoryPlatformAuditStore()
}

export function __setPlatformAuditStoreForTests(store: PlatformAuditStore | null): void {
  testStore = store
}
