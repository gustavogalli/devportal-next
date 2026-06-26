import { asc, eq, sql } from 'drizzle-orm'
import { getDb } from '@/db'
import { discoveryQueue } from '@/db/discovery_queue_schema'

// Fila durável de discovery sync. Espelha o padrão dos demais stores: interface
// + impl in-memory (teste/degradação) + impl MySQL (claim atômico via
// transação FOR UPDATE SKIP LOCKED). `ensureSchema` cria a tabela idempotente.

export type DiscoveryTaskStatus = 'pending' | 'processing' | 'success' | 'failed'

export type DiscoveryTask = {
  id: string
  source: string
  status: DiscoveryTaskStatus
  payload: unknown
  queuedAt: number
  startedAt: number | null
  finishedAt: number | null
  attempts: number
  error: string | null
}

export interface DiscoveryQueueStore {
  ensureSchema(): Promise<{ created: boolean }>
  enqueue(source: string, payload?: unknown): Promise<DiscoveryTask>
  /** Move 1 tarefa pending→processing atomicamente; null se a fila está vazia. */
  claimNext(): Promise<DiscoveryTask | null>
  complete(id: string): Promise<void>
  fail(id: string, error: string): Promise<void>
  pendingCount(): Promise<number>
  list(): Promise<DiscoveryTask[]>
}

type Clock = () => number
const defaultClock: Clock = () => Math.floor(Date.now() / 1000)

export class InMemoryDiscoveryQueueStore implements DiscoveryQueueStore {
  private readonly tasks: DiscoveryTask[] = []
  private seq = 1
  private readonly now: Clock

  constructor(opts: { now?: Clock } = {}) {
    this.now = opts.now ?? defaultClock
  }

  async ensureSchema(): Promise<{ created: boolean }> {
    return { created: false }
  }

  async enqueue(source: string, payload?: unknown): Promise<DiscoveryTask> {
    const task: DiscoveryTask = {
      id: String(this.seq++),
      source,
      status: 'pending',
      payload: payload ?? null,
      queuedAt: this.now(),
      startedAt: null,
      finishedAt: null,
      attempts: 0,
      error: null,
    }
    this.tasks.push(task)
    return { ...task }
  }

  async claimNext(): Promise<DiscoveryTask | null> {
    const task = this.tasks.find((t) => t.status === 'pending')
    if (!task) return null
    task.status = 'processing'
    task.startedAt = this.now()
    task.attempts += 1
    return { ...task }
  }

  async complete(id: string): Promise<void> {
    const task = this.tasks.find((t) => t.id === id)
    if (task) {
      task.status = 'success'
      task.finishedAt = this.now()
      task.error = null
    }
  }

  async fail(id: string, error: string): Promise<void> {
    const task = this.tasks.find((t) => t.id === id)
    if (task) {
      task.status = 'failed'
      task.finishedAt = this.now()
      task.error = error.slice(0, 1000)
    }
  }

  async pendingCount(): Promise<number> {
    return this.tasks.filter((t) => t.status === 'pending').length
  }

  async list(): Promise<DiscoveryTask[]> {
    return this.tasks.map((t) => ({ ...t }))
  }
}

function rowToTask(row: typeof discoveryQueue.$inferSelect): DiscoveryTask {
  return {
    id: String(row.id),
    source: row.source,
    status: row.status as DiscoveryTaskStatus,
    payload: row.payload ?? null,
    queuedAt: row.queuedAt,
    startedAt: row.startedAt ?? null,
    finishedAt: row.finishedAt ?? null,
    attempts: row.attempts,
    error: row.error ?? null,
  }
}

export class MysqlDiscoveryQueueStore implements DiscoveryQueueStore {
  private readonly now: Clock

  constructor(opts: { now?: Clock } = {}) {
    this.now = opts.now ?? defaultClock
  }

  async ensureSchema(): Promise<{ created: boolean }> {
    await getDb().execute(sql`
      CREATE TABLE IF NOT EXISTS dasa_portal_discovery_queue (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        source VARCHAR(64) NOT NULL,
        status VARCHAR(16) NOT NULL,
        payload JSON NULL,
        queued_at INT UNSIGNED NOT NULL,
        started_at INT UNSIGNED NULL,
        finished_at INT UNSIGNED NULL,
        attempts INT UNSIGNED NOT NULL,
        error TEXT NULL,
        INDEX idx_status (status)
      )
    `)
    return { created: true }
  }

  async enqueue(source: string, payload?: unknown): Promise<DiscoveryTask> {
    const queuedAt = this.now()
    const result = await getDb()
      .insert(discoveryQueue)
      .values({ source, status: 'pending', payload: payload ?? null, queuedAt, attempts: 0 })
    const insertId = (result as unknown as Array<{ insertId: number }>)[0]?.insertId
    return {
      id: String(insertId ?? 0),
      source,
      status: 'pending',
      payload: payload ?? null,
      queuedAt,
      startedAt: null,
      finishedAt: null,
      attempts: 0,
      error: null,
    }
  }

  async claimNext(): Promise<DiscoveryTask | null> {
    const now = this.now()
    return getDb().transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(discoveryQueue)
        .where(eq(discoveryQueue.status, 'pending'))
        .orderBy(asc(discoveryQueue.id))
        .limit(1)
        .for('update', { skipLocked: true })
      const row = rows[0]
      if (!row) return null
      await tx
        .update(discoveryQueue)
        .set({ status: 'processing', startedAt: now, attempts: row.attempts + 1 })
        .where(eq(discoveryQueue.id, row.id))
      return rowToTask({ ...row, status: 'processing', startedAt: now, attempts: row.attempts + 1 })
    })
  }

  async complete(id: string): Promise<void> {
    await getDb()
      .update(discoveryQueue)
      .set({ status: 'success', finishedAt: this.now(), error: null })
      .where(eq(discoveryQueue.id, Number(id)))
  }

  async fail(id: string, error: string): Promise<void> {
    await getDb()
      .update(discoveryQueue)
      .set({ status: 'failed', finishedAt: this.now(), error: error.slice(0, 1000) })
      .where(eq(discoveryQueue.id, Number(id)))
  }

  async pendingCount(): Promise<number> {
    const rows = await getDb()
      .select({ count: sql<number>`count(*)` })
      .from(discoveryQueue)
      .where(eq(discoveryQueue.status, 'pending'))
    return Number(rows[0]?.count ?? 0)
  }

  async list(): Promise<DiscoveryTask[]> {
    const rows = await getDb().select().from(discoveryQueue).orderBy(asc(discoveryQueue.id))
    return rows.map(rowToTask)
  }
}

let testStore: DiscoveryQueueStore | null = null

export function getDiscoveryQueueStore(): DiscoveryQueueStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlDiscoveryQueueStore()
  return new InMemoryDiscoveryQueueStore()
}

export function __setDiscoveryQueueStoreForTests(store: DiscoveryQueueStore | null): void {
  testStore = store
}
