import { beforeEach, describe, expect, it, vi } from 'vitest'
import { enqueueDiscoverySync, enqueueDiscoverySyncThrottled, runDiscoveryWorker } from './worker'
import { __resetLocksForTests } from './lock'
import { InMemoryDiscoveryQueueStore } from './queue'
import type { DiscoveryAutomationSummary } from './automation'

const okSummary: DiscoveryAutomationSummary = {
  acquired: true,
  discoveredProducts: 1,
  draftsCreated: 0,
}

describe('discovery worker', () => {
  it('enqueueDiscoverySync empilha tarefa pending', async () => {
    const queue = new InMemoryDiscoveryQueueStore()
    const task = await enqueueDiscoverySync('cron', { queue })
    expect(task.status).toBe('pending')
    expect(await queue.pendingCount()).toBe(1)
  })

  it('drena a fila processando todas as tarefas (complete)', async () => {
    const queue = new InMemoryDiscoveryQueueStore()
    await enqueueDiscoverySync('cron', { queue })
    await enqueueDiscoverySync('admin', { queue })
    const automation = vi.fn(async () => okSummary)

    const result = await runDiscoveryWorker({ queue, automation })

    expect(result.processed).toBe(2)
    expect(result.results.every((r) => r.ok)).toBe(true)
    expect(automation).toHaveBeenCalledTimes(2)
    expect(await queue.pendingCount()).toBe(0)
    const tasks = await queue.list()
    expect(tasks.every((t) => t.status === 'success')).toBe(true)
  })

  it('tarefa cuja automação lança vira failed e o worker continua', async () => {
    const queue = new InMemoryDiscoveryQueueStore()
    await enqueueDiscoverySync('cron', { queue })
    const automation = vi.fn(async () => {
      throw new Error('apigee down')
    })

    const result = await runDiscoveryWorker({ queue, automation })

    expect(result.processed).toBe(1)
    expect(result.results[0]?.ok).toBe(false)
    expect(result.results[0]?.error).toBe('apigee down')
    expect((await queue.list())[0]?.status).toBe('failed')
  })

  it('fila vazia → processed 0', async () => {
    const queue = new InMemoryDiscoveryQueueStore()
    const result = await runDiscoveryWorker({ queue, automation: vi.fn(async () => okSummary) })
    expect(result.processed).toBe(0)
  })

  it('respeita maxTasks como backstop', async () => {
    const queue = new InMemoryDiscoveryQueueStore()
    for (let i = 0; i < 5; i++) await enqueueDiscoverySync('cron', { queue })
    const result = await runDiscoveryWorker({ queue, automation: vi.fn(async () => okSummary), maxTasks: 2 })
    expect(result.processed).toBe(2)
    expect(await queue.pendingCount()).toBe(3)
  })
})

describe('enqueueDiscoverySyncThrottled (#13 lock de fila)', () => {
  beforeEach(() => __resetLocksForTests())

  it('empilha na 1ª vez e bloqueia (throttled) dentro da janela do TTL', async () => {
    const queue = new InMemoryDiscoveryQueueStore()
    let t = 1000
    const now = () => t
    const first = await enqueueDiscoverySyncThrottled('cron', { queue, ttlMs: 900_000, now })
    expect(first).toEqual({ enqueued: true, task: expect.objectContaining({ status: 'pending' }) })

    // Ainda dentro da janela → throttled, não empilha.
    t = 1000 + 899_000
    const second = await enqueueDiscoverySyncThrottled('cron', { queue, ttlMs: 900_000, now })
    expect(second).toEqual({ enqueued: false, reason: 'throttled' })
    expect(await queue.pendingCount()).toBe(1)
  })

  it('reempilha depois que a janela do TTL expira', async () => {
    const queue = new InMemoryDiscoveryQueueStore()
    let t = 1000
    const now = () => t
    await enqueueDiscoverySyncThrottled('cron', { queue, ttlMs: 900_000, now })
    t = 1000 + 900_001 // janela expirou
    const again = await enqueueDiscoverySyncThrottled('cron', { queue, ttlMs: 900_000, now })
    expect(again.enqueued).toBe(true)
    expect(await queue.pendingCount()).toBe(2)
  })

  it('libera o lock quando o enqueue falha (não consome a janela de throttle)', async () => {
    // Store cujo enqueue lança: simula erro de DB.
    const failing = {
      ...new InMemoryDiscoveryQueueStore(),
      ensureSchema: async () => ({ created: false }),
      enqueue: async () => {
        throw new Error('db down')
      },
    } as unknown as InMemoryDiscoveryQueueStore
    const now = () => 1000
    await expect(
      enqueueDiscoverySyncThrottled('cron', { queue: failing, ttlMs: 900_000, now }),
    ).rejects.toThrow('db down')

    // Lock foi liberado → uma nova tentativa (com store sadio) empilha na mesma janela.
    const ok = new InMemoryDiscoveryQueueStore()
    const retry = await enqueueDiscoverySyncThrottled('cron', { queue: ok, ttlMs: 900_000, now })
    expect(retry.enqueued).toBe(true)
  })
})
