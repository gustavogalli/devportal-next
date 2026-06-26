import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Bloco 1 — rota de histórico de revisões. Mock das funções de dados do store;
// ContentStoreError fica real (importOriginal).

const { getContentByIdMock, listContentRevisionsMock } = vi.hoisted(() => ({
  getContentByIdMock: vi.fn(),
  listContentRevisionsMock: vi.fn(),
}))

vi.mock('@/lib/content/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/content/store')>()
  return {
    ...actual,
    getContentById: getContentByIdMock,
    listContentRevisions: listContentRevisionsMock,
  }
})

import { GET } from './route'
import type { ContentItem, ContentRevision } from '@/lib/content/store'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }
const VALID_ID = '11111111-1111-4111-8111-111111111111'

function getReq(id: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost/api/portal/admin/content/${id}/revisions`, { headers })
}
function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}
function item(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: VALID_ID, type: 'doc', slug: 'g', title: 'Guia', summary: '', bodyMarkdown: '# x',
    status: 'draft', authorId: 'admin', createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z', publishedAt: null, scheduledFor: null, ...o,
  }
}
function rev(o: Partial<ContentRevision> = {}): ContentRevision {
  return {
    id: '22222222-2222-4222-8222-222222222222', contentId: VALID_ID, revision: 1,
    title: 'Guia', summary: '', bodyMarkdown: '# corpo grande', slug: 'g', status: 'draft',
    scheduledFor: null, editorId: 'admin', note: 'Criação', createdAt: '2026-06-25T00:00:00.000Z', ...o,
  }
}

describe('GET /api/portal/admin/content/[id]/revisions', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    getContentByIdMock.mockReset()
    listContentRevisionsMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const res = await GET(getReq(VALID_ID), ctx(VALID_ID))
    expect(res.status).toBe(401)
    expect(listContentRevisionsMock).not.toHaveBeenCalled()
  })

  it('403 não-admin', async () => {
    const res = await GET(
      getReq(VALID_ID, { 'x-dev-user-id': 'dev', 'x-dev-user-roles': 'authenticated' }),
      ctx(VALID_ID),
    )
    expect(res.status).toBe(403)
  })

  it('400 id inválido', async () => {
    const res = await GET(getReq('bad id!', adminHeaders), ctx('bad id!'))
    expect(res.status).toBe(400)
    expect(getContentByIdMock).not.toHaveBeenCalled()
  })

  it('404 conteúdo inexistente', async () => {
    getContentByIdMock.mockResolvedValueOnce(null)
    const res = await GET(getReq(VALID_ID, adminHeaders), ctx(VALID_ID))
    expect(res.status).toBe(404)
  })

  it('200 + revisions slim (sem bodyMarkdown)', async () => {
    getContentByIdMock.mockResolvedValueOnce(item())
    listContentRevisionsMock.mockResolvedValueOnce([rev({ revision: 2, note: 'Atualização' }), rev()])
    const res = await GET(getReq(VALID_ID, { ...adminHeaders, 'x-request-id': 'r1' }), ctx(VALID_ID))
    expect(res.status).toBe(200)
    expect(res.headers.get('x-request-id')).toBe('r1')
    const body = await res.json()
    expect(body.revisions).toHaveLength(2)
    expect(body.revisions[0]).toMatchObject({ revision: 2, note: 'Atualização' })
    expect(body.revisions[0]).not.toHaveProperty('bodyMarkdown')
  })

  it('500 quando o store falha', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getContentByIdMock.mockResolvedValueOnce(item())
    listContentRevisionsMock.mockRejectedValueOnce(new Error('db down'))
    const res = await GET(getReq(VALID_ID, adminHeaders), ctx(VALID_ID))
    expect(res.status).toBe(500)
    spy.mockRestore()
  })
})
