import { runPlatformDiscoveryAutomation, type DiscoveryAutomationSummary } from './automation'
import { acquireLock } from './lock'
import { getDiscoveryQueueStore, type DiscoveryQueueStore, type DiscoveryTask } from './queue'
import type { ReconcileSource } from '../platformAudit/reconcile'

// Worker da fila de discovery — drena a fila (claim→automation→complete/fail).
// Disparado pelo cron (systemd timer) na VM HML. O enqueue é separado para o
// agendador empilhar tarefas sem rodar a automação no mesmo processo.

const DEFAULT_MAX_TASKS = 25

/** Lock de enfileiramento (#13): janela mínima entre enqueues (≥900s). */
export const LOCK_DISCOVERY_QUEUE = 'dasa_portal_fixes_apigee_discovery_queue'
const DEFAULT_QUEUE_LOCK_TTL_MS = 900_000

export type EnqueueOutcome =
  | { enqueued: true; task: DiscoveryTask }
  | { enqueued: false; reason: 'throttled' }

export type WorkerResult = {
  processed: number
  results: Array<{ id: string; ok: boolean; summary?: DiscoveryAutomationSummary; error?: string }>
}

export type WorkerDeps = {
  queue?: DiscoveryQueueStore
  automation?: (source: ReconcileSource, opts: { createDraftDocs?: boolean }) => Promise<DiscoveryAutomationSummary>
  createDraftDocs?: boolean
  maxTasks?: number
}

/** Empilha uma tarefa de discovery sync na fila durável. */
export async function enqueueDiscoverySync(
  source: string,
  deps: { queue?: DiscoveryQueueStore } = {},
): Promise<DiscoveryTask> {
  const queue = deps.queue ?? getDiscoveryQueueStore()
  await queue.ensureSchema()
  return queue.enqueue(source)
}

/**
 * Empilha com throttle (#13): adquire o lock de fila com TTL = intervalo e
 * **não o libera** — o TTL é a janela mínima entre enfileiramentos (≠ withLock,
 * que solta no finally). Se o lock está ativo, retorna `throttled` sem empilhar.
 */
export async function enqueueDiscoverySyncThrottled(
  source: string,
  deps: { queue?: DiscoveryQueueStore; ttlMs?: number; now?: () => number } = {},
): Promise<EnqueueOutcome> {
  const handle = acquireLock(LOCK_DISCOVERY_QUEUE, {
    ttlMs: deps.ttlMs ?? DEFAULT_QUEUE_LOCK_TTL_MS,
    now: deps.now,
  })
  if (!handle) return { enqueued: false, reason: 'throttled' }
  try {
    const task = await enqueueDiscoverySync(source, { queue: deps.queue })
    return { enqueued: true, task }
  } catch (err) {
    // Um enqueue que FALHOU não deve consumir a janela de throttle: libera o
    // lock para que a próxima tentativa não fique bloqueada pelo TTL inteiro.
    handle.release()
    throw err
  }
}

/** Drena a fila até esvaziar (limitado por maxTasks como backstop). */
export async function runDiscoveryWorker(deps: WorkerDeps = {}): Promise<WorkerResult> {
  const queue = deps.queue ?? getDiscoveryQueueStore()
  const automation =
    deps.automation ?? ((source, opts) => runPlatformDiscoveryAutomation(source, opts))
  // Conservador: o cron automático NÃO cria rascunhos de API Doc (mutação no
  // catálogo) por padrão — só roda discovery read-only + reconcile de auditoria.
  // Criação de rascunhos é opt-in explícito (createDraftDocs: true).
  const createDraftDocs = deps.createDraftDocs ?? false
  const maxTasks = deps.maxTasks ?? DEFAULT_MAX_TASKS

  await queue.ensureSchema()

  const results: WorkerResult['results'] = []
  let processed = 0

  while (processed < maxTasks) {
    const task = await queue.claimNext()
    if (!task) break
    try {
      const summary = await automation(task.source as ReconcileSource, { createDraftDocs })
      await queue.complete(task.id)
      results.push({ id: task.id, ok: true, summary })
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      await queue.fail(task.id, error)
      results.push({ id: task.id, ok: false, error })
    }
    processed += 1
  }

  return { processed, results }
}
