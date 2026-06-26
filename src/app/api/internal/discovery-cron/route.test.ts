import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getEnvMock, enqueueMock, runWorkerMock } = vi.hoisted(() => ({
  getEnvMock: vi.fn(),
  enqueueMock: vi.fn(),
  runWorkerMock: vi.fn(),
}))

vi.mock('@/lib/env', () => ({ getEnv: getEnvMock }))
vi.mock('@/lib/platformDiscovery/worker', () => ({
  enqueueDiscoverySyncThrottled: enqueueMock,
  runDiscoveryWorker: runWorkerMock,
}))

import { POST } from './route'

function req(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/internal/discovery-cron', { method: 'POST', headers })
}

describe('POST /api/internal/discovery-cron', () => {
  beforeEach(() => {
    getEnvMock.mockReset()
    enqueueMock.mockReset()
    runWorkerMock.mockReset()
  })

  it('503 quando DISCOVERY_CRON_TOKEN ausente', async () => {
    getEnvMock.mockReturnValue({ DISCOVERY_CRON_TOKEN: undefined })
    const r = await POST(req({ 'x-cron-token': 'qualquer' }))
    expect(r.status).toBe(503)
    expect(enqueueMock).not.toHaveBeenCalled()
  })

  it('401 sem header de token', async () => {
    getEnvMock.mockReturnValue({ DISCOVERY_CRON_TOKEN: 'secret' })
    const r = await POST(req())
    expect(r.status).toBe(401)
    expect(enqueueMock).not.toHaveBeenCalled()
  })

  it('401 com token errado', async () => {
    getEnvMock.mockReturnValue({ DISCOVERY_CRON_TOKEN: 'secret' })
    const r = await POST(req({ 'x-cron-token': 'errado' }))
    expect(r.status).toBe(401)
  })

  it('200 com token correto → enfileira + roda worker', async () => {
    getEnvMock.mockReturnValue({ DISCOVERY_CRON_TOKEN: 'secret' })
    enqueueMock.mockResolvedValueOnce({ enqueued: true, task: { id: '7' } })
    runWorkerMock.mockResolvedValueOnce({ processed: 1, results: [{ id: '7', ok: true }] })
    const r = await POST(req({ 'x-cron-token': 'secret', 'x-request-id': 'req-c-1' }))
    expect(r.status).toBe(200)
    expect(r.headers.get('x-request-id')).toBe('req-c-1')
    const body = await r.json()
    expect(body.enqueued).toBe('7')
    expect(body.throttled).toBe(false)
    expect(body.processed).toBe(1)
    expect(enqueueMock).toHaveBeenCalledWith('cron')
    expect(runWorkerMock).toHaveBeenCalled()
  })

  it('throttled → não empilha (enqueued null) mas ainda drena a fila', async () => {
    getEnvMock.mockReturnValue({ DISCOVERY_CRON_TOKEN: 'secret' })
    enqueueMock.mockResolvedValueOnce({ enqueued: false, reason: 'throttled' })
    runWorkerMock.mockResolvedValueOnce({ processed: 0, results: [] })
    const r = await POST(req({ 'x-cron-token': 'secret' }))
    expect(r.status).toBe(200)
    const body = await r.json()
    expect(body.enqueued).toBeNull()
    expect(body.throttled).toBe(true)
    expect(runWorkerMock).toHaveBeenCalled()
  })

  it('500 quando o worker lança', async () => {
    getEnvMock.mockReturnValue({ DISCOVERY_CRON_TOKEN: 'secret' })
    enqueueMock.mockResolvedValueOnce({ enqueued: true, task: { id: '7' } })
    runWorkerMock.mockRejectedValueOnce(new Error('db down'))
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await POST(req({ 'x-cron-token': 'secret' }))
    expect(r.status).toBe(500)
    consoleSpy.mockRestore()
  })
})
