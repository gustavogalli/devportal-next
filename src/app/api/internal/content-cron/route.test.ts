import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Bloco 1 — cron interno de publicação agendada. Mock de publishDueScheduledContent
// e do env (token). Espelha o teste do discovery-cron.

const { publishDueScheduledContentMock, getEnvMock } = vi.hoisted(() => ({
  publishDueScheduledContentMock: vi.fn(),
  getEnvMock: vi.fn(),
}))

vi.mock('@/lib/content/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/content/store')>()
  return { ...actual, publishDueScheduledContent: publishDueScheduledContentMock }
})
vi.mock('@/lib/env', () => ({ getEnv: getEnvMock }))

import { POST } from './route'
import type { ContentItem } from '@/lib/content/store'

const TOKEN = 'x'.repeat(40)

function req(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/internal/content-cron', { method: 'POST', headers })
}
function item(id: string): ContentItem {
  return {
    id, type: 'post', slug: id, title: id, summary: '', bodyMarkdown: '',
    status: 'published', authorId: 'system', createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z', publishedAt: '2026-06-25T00:00:00.000Z', scheduledFor: null,
  }
}

describe('POST /api/internal/content-cron', () => {
  beforeEach(() => {
    publishDueScheduledContentMock.mockReset()
    getEnvMock.mockReset()
    getEnvMock.mockReturnValue({ CONTENT_CRON_TOKEN: TOKEN })
  })
  afterEach(() => vi.restoreAllMocks())

  it('503 sem CONTENT_CRON_TOKEN', async () => {
    getEnvMock.mockReturnValue({ CONTENT_CRON_TOKEN: undefined })
    const res = await POST(req({ 'x-cron-token': TOKEN }))
    expect(res.status).toBe(503)
    expect(publishDueScheduledContentMock).not.toHaveBeenCalled()
  })

  it('401 token ausente/errado', async () => {
    const res = await POST(req({ 'x-cron-token': 'errado' }))
    expect(res.status).toBe(401)
    expect(publishDueScheduledContentMock).not.toHaveBeenCalled()
  })

  it('200 promove agendados vencidos', async () => {
    publishDueScheduledContentMock.mockResolvedValueOnce([item('a'), item('b')])
    const res = await POST(req({ 'x-cron-token': TOKEN, 'x-request-id': 'r1' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('x-request-id')).toBe('r1')
    expect(await res.json()).toMatchObject({ promoted: 2, ids: ['a', 'b'] })
  })

  it('500 quando a promoção falha', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    publishDueScheduledContentMock.mockRejectedValueOnce(new Error('db down'))
    const res = await POST(req({ 'x-cron-token': TOKEN }))
    expect(res.status).toBe(500)
    spy.mockRestore()
  })
})
