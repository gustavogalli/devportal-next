import { describe, expect, it } from 'vitest'
import { InMemoryDiscoveryQueueStore } from './queue'

function clockFrom(start: number): () => number {
  let t = start
  return () => t++
}

describe('platformDiscovery InMemory queue', () => {
  it('enqueue cria tarefa pending e pendingCount reflete', async () => {
    const q = new InMemoryDiscoveryQueueStore({ now: clockFrom(100) })
    await q.enqueue('cron', { reason: 'tick' })
    expect(await q.pendingCount()).toBe(1)
    const tasks = await q.list()
    expect(tasks[0]?.status).toBe('pending')
    expect(tasks[0]?.source).toBe('cron')
  })

  it('claimNext move pending→processing em ordem FIFO e incrementa attempts', async () => {
    const q = new InMemoryDiscoveryQueueStore({ now: clockFrom(100) })
    await q.enqueue('cron')
    await q.enqueue('admin')
    const first = await q.claimNext()
    expect(first?.source).toBe('cron')
    expect(first?.status).toBe('processing')
    expect(first?.attempts).toBe(1)
    expect(await q.pendingCount()).toBe(1)
  })

  it('claimNext devolve null com fila vazia ou sem pending', async () => {
    const q = new InMemoryDiscoveryQueueStore({ now: clockFrom(100) })
    expect(await q.claimNext()).toBeNull()
    await q.enqueue('cron')
    await q.claimNext()
    expect(await q.claimNext()).toBeNull()
  })

  it('complete marca success', async () => {
    const q = new InMemoryDiscoveryQueueStore({ now: clockFrom(100) })
    await q.enqueue('cron')
    const task = await q.claimNext()
    await q.complete(task!.id)
    const tasks = await q.list()
    expect(tasks[0]?.status).toBe('success')
    expect(tasks[0]?.finishedAt).not.toBeNull()
  })

  it('fail marca failed com erro truncado', async () => {
    const q = new InMemoryDiscoveryQueueStore({ now: clockFrom(100) })
    await q.enqueue('cron')
    const task = await q.claimNext()
    await q.fail(task!.id, 'x'.repeat(2000))
    const tasks = await q.list()
    expect(tasks[0]?.status).toBe('failed')
    expect(tasks[0]?.error?.length).toBe(1000)
  })
})
