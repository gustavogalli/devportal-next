import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Bloco 1 — rota de reverter conteúdo para uma revisão. Mock de
// revertContentToRevision; ContentStoreError fica real (importOriginal).

const { revertContentToRevisionMock } = vi.hoisted(() => ({
  revertContentToRevisionMock: vi.fn(),
}))

vi.mock('@/lib/content/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/content/store')>()
  return {
    ...actual,
    revertContentToRevision: revertContentToRevisionMock,
  }
})

import { POST } from './route'
import { ContentStoreError, type ContentItem } from '@/lib/content/store'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }
const VALID_ID = '11111111-1111-4111-8111-111111111111'
const REV_ID = '22222222-2222-4222-8222-222222222222'

function postReq(id: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost/api/portal/admin/content/${id}/revert`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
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

describe('POST /api/portal/admin/content/[id]/revert', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    revertContentToRevisionMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const res = await POST(postReq(VALID_ID, { revisionId: REV_ID }), ctx(VALID_ID))
    expect(res.status).toBe(401)
    expect(revertContentToRevisionMock).not.toHaveBeenCalled()
  })

  it('403 não-admin', async () => {
    const res = await POST(
      postReq(VALID_ID, { revisionId: REV_ID }, { 'x-dev-user-id': 'dev', 'x-dev-user-roles': 'authenticated' }),
      ctx(VALID_ID),
    )
    expect(res.status).toBe(403)
  })

  it('400 id inválido', async () => {
    const res = await POST(postReq('bad!', { revisionId: REV_ID }, adminHeaders), ctx('bad!'))
    expect(res.status).toBe(400)
  })

  it('400 revisionId ausente/inválido', async () => {
    const res = await POST(postReq(VALID_ID, { revisionId: 'x y z' }, adminHeaders), ctx(VALID_ID))
    expect(res.status).toBe(400)
    expect(revertContentToRevisionMock).not.toHaveBeenCalled()
  })

  it('200 reverte e passa o editorId do admin', async () => {
    revertContentToRevisionMock.mockResolvedValueOnce(item({ title: 'Revertido' }))
    const res = await POST(postReq(VALID_ID, { revisionId: REV_ID }, { ...adminHeaders, 'x-request-id': 'r3' }), ctx(VALID_ID))
    expect(res.status).toBe(200)
    expect(res.headers.get('x-request-id')).toBe('r3')
    expect(revertContentToRevisionMock).toHaveBeenCalledWith(VALID_ID, REV_ID, 'admin')
    expect(await res.json()).toMatchObject({ title: 'Revertido' })
  })

  it('404 quando a revisão não existe (ContentStoreError)', async () => {
    revertContentToRevisionMock.mockRejectedValueOnce(new ContentStoreError('Revisão não encontrada.', 404))
    const res = await POST(postReq(VALID_ID, { revisionId: REV_ID }, adminHeaders), ctx(VALID_ID))
    expect(res.status).toBe(404)
  })

  it('400 JSON inválido', async () => {
    const res = await POST(postReq(VALID_ID, '{ not json', adminHeaders), ctx(VALID_ID))
    expect(res.status).toBe(400)
  })
})
