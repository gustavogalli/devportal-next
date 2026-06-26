import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// CMS Increment 2 — rota de coleção de conteúdo editorial admin.
// GET lista (inclui rascunhos, filtro opcional ?type=) · POST cria.
// Mock só das funções de dados do store; ContentStoreError fica real (importOriginal).

const { listContentForAdminMock, createContentMock } = vi.hoisted(() => ({
  listContentForAdminMock: vi.fn(),
  createContentMock: vi.fn(),
}))

vi.mock('@/lib/content/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/content/store')>()
  return {
    ...actual,
    listContentForAdmin: listContentForAdminMock,
    createContent: createContentMock,
  }
})

import { GET, POST } from './route'
import { ContentStoreError, type ContentItem } from '@/lib/content/store'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function getReq(query = '', headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost/api/portal/admin/content${query}`, { headers })
}

function postReq(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/content', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function item(o: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'c-1',
    type: 'post',
    slug: 'ola',
    title: 'Olá',
    summary: '',
    bodyMarkdown: '# Olá',
    status: 'draft',
    authorId: 'admin',
    createdAt: '2026-06-25T00:00:00.000Z',
    updatedAt: '2026-06-25T00:00:00.000Z',
    publishedAt: null,
    scheduledFor: null,
    ...o,
  }
}

describe('GET /api/portal/admin/content', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    listContentForAdminMock.mockReset()
    createContentMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const res = await GET(getReq())
    expect(res.status).toBe(401)
    expect(listContentForAdminMock).not.toHaveBeenCalled()
  })

  it('403 autenticado não-admin', async () => {
    const res = await GET(getReq('', { 'x-dev-user-id': 'dev', 'x-dev-user-roles': 'authenticated' }))
    expect(res.status).toBe(403)
    expect(listContentForAdminMock).not.toHaveBeenCalled()
  })

  it('200 + items, ecoa x-request-id, sem filtro chama listForAdmin(undefined)', async () => {
    listContentForAdminMock.mockResolvedValueOnce([item()])
    const res = await GET(getReq('', { ...adminHeaders, 'x-request-id': 'r1' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('x-request-id')).toBe('r1')
    const body = await res.json()
    expect(body).toMatchObject({ items: [{ id: 'c-1', title: 'Olá' }] })
    // Lista é slim: não trafega bodyMarkdown/authorId.
    expect(body.items[0]).not.toHaveProperty('bodyMarkdown')
    expect(body.items[0]).not.toHaveProperty('authorId')
    expect(listContentForAdminMock).toHaveBeenCalledWith(undefined)
  })

  it('filtra por ?type= válido', async () => {
    listContentForAdminMock.mockResolvedValueOnce([])
    await GET(getReq('?type=faq', adminHeaders))
    expect(listContentForAdminMock).toHaveBeenCalledWith('faq')
  })

  it('400 quando ?type= inválido', async () => {
    const res = await GET(getReq('?type=banana', adminHeaders))
    expect(res.status).toBe(400)
    expect(listContentForAdminMock).not.toHaveBeenCalled()
  })

  it('500 quando o store falha', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listContentForAdminMock.mockRejectedValueOnce(new Error('db down'))
    const res = await GET(getReq('', adminHeaders))
    expect(res.status).toBe(500)
    spy.mockRestore()
  })
})

describe('POST /api/portal/admin/content', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    listContentForAdminMock.mockReset()
    createContentMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const res = await POST(postReq({ type: 'post', title: 'X' }))
    expect(res.status).toBe(401)
    expect(createContentMock).not.toHaveBeenCalled()
  })

  it('403 não-admin', async () => {
    const res = await POST(
      postReq({ type: 'post', title: 'X' }, { 'x-dev-user-id': 'dev', 'x-dev-user-roles': 'authenticated' }),
    )
    expect(res.status).toBe(403)
  })

  it('201 cria e passa o authorId do admin', async () => {
    createContentMock.mockResolvedValueOnce(item({ title: 'Novo' }))
    const res = await POST(postReq({ type: 'post', title: 'Novo' }, { ...adminHeaders, 'x-request-id': 'r2' }))
    expect(res.status).toBe(201)
    expect(res.headers.get('x-request-id')).toBe('r2')
    expect(createContentMock).toHaveBeenCalledWith({ type: 'post', title: 'Novo' }, 'admin')
    expect(await res.json()).toMatchObject({ title: 'Novo' })
  })

  it('422 + errors quando o store reprova (ContentStoreError)', async () => {
    createContentMock.mockRejectedValueOnce(
      new ContentStoreError('Conteúdo inválido.', 422, { title: 'Título obrigatório.' }),
    )
    const res = await POST(postReq({ type: 'post' }, adminHeaders))
    expect(res.status).toBe(422)
    expect(await res.json()).toMatchObject({ errors: { title: 'Título obrigatório.' } })
  })

  it('400 quando o JSON é inválido', async () => {
    const res = await POST(postReq('{ not json', adminHeaders))
    expect(res.status).toBe(400)
    expect(createContentMock).not.toHaveBeenCalled()
  })

  it('413 quando o body excede o cap', async () => {
    const res = await POST(
      postReq({ type: 'post', title: 'X' }, { ...adminHeaders, 'content-length': String(2 * 1024 * 1024) }),
    )
    expect(res.status).toBe(413)
    expect(createContentMock).not.toHaveBeenCalled()
  })
})
