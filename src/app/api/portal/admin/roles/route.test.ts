import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Bloco 3 — rotas de papéis (collection + item). Mock das funções de dados;
// RoleStoreError fica real (importOriginal).

const { listRolesMock, createRoleMock, updateRoleMock, deleteRoleMock } = vi.hoisted(() => ({
  listRolesMock: vi.fn(),
  createRoleMock: vi.fn(),
  updateRoleMock: vi.fn(),
  deleteRoleMock: vi.fn(),
}))

vi.mock('@/lib/access/rolesStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/access/rolesStore')>()
  return {
    ...actual,
    listRoles: listRolesMock,
    createRole: createRoleMock,
    updateRole: updateRoleMock,
    deleteRole: deleteRoleMock,
  }
})

import { GET, POST } from './route'
import { PUT, DELETE } from './[id]/route'
import { RoleStoreError } from '@/lib/access/rolesStore'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }
const devHeaders = { 'x-dev-user-id': 'dev', 'x-dev-user-roles': 'authenticated' }
const RID = '11111111-1111-4111-8111-111111111111'

function req(method: string, body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/roles', {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
}
function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}
const role = { id: RID, machineName: 'editor', label: 'Editor', description: '', permissions: ['content.edit'], isSystem: false, weight: 0, createdAt: '', updatedAt: '' }

describe('roles — collection', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    vi.clearAllMocks()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('GET 401/403', async () => {
    expect((await GET(req('GET'))).status).toBe(401)
    expect((await GET(req('GET', undefined, devHeaders))).status).toBe(403)
  })

  it('GET 200 lista', async () => {
    listRolesMock.mockResolvedValueOnce([role])
    const res = await GET(req('GET', undefined, adminHeaders))
    expect(res.status).toBe(200)
    expect((await res.json()).roles).toHaveLength(1)
  })

  it('POST 201 cria', async () => {
    createRoleMock.mockResolvedValueOnce(role)
    const res = await POST(req('POST', { label: 'Editor', permissions: ['content.edit'] }, adminHeaders))
    expect(res.status).toBe(201)
    expect(createRoleMock).toHaveBeenCalledWith({ label: 'Editor', permissions: ['content.edit'] })
  })

  it('POST 422 store reprova', async () => {
    createRoleMock.mockRejectedValueOnce(new RoleStoreError('Papel inválido.', 422, { label: 'Nome obrigatório.' }))
    const res = await POST(req('POST', {}, adminHeaders))
    expect(res.status).toBe(422)
  })
})

describe('roles — item', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    vi.clearAllMocks()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('PUT 200 edita permissões', async () => {
    updateRoleMock.mockResolvedValueOnce({ ...role, permissions: ['content.edit', 'content.moderate'] })
    const res = await PUT(req('PUT', { permissions: ['content.edit', 'content.moderate'] }, adminHeaders), ctx(RID))
    expect(res.status).toBe(200)
  })

  it('PUT 400 id inválido', async () => {
    const res = await PUT(req('PUT', { label: 'X' }, adminHeaders), ctx('bad id'))
    expect(res.status).toBe(400)
  })

  it('DELETE 422 papel de sistema', async () => {
    deleteRoleMock.mockRejectedValueOnce(new RoleStoreError('Papéis do sistema não podem ser excluídos.', 422))
    const res = await DELETE(req('DELETE', undefined, adminHeaders), ctx('role-administrator'))
    expect(res.status).toBe(422)
  })

  it('DELETE 204 papel custom', async () => {
    deleteRoleMock.mockResolvedValueOnce(undefined)
    const res = await DELETE(req('DELETE', undefined, adminHeaders), ctx(RID))
    expect(res.status).toBe(204)
  })
})
