import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Bloco 3 — rota de extensões/módulos. Mock das funções de dados; ModuleStoreError real.

const { listModulesMock, setModuleEnabledMock } = vi.hoisted(() => ({
  listModulesMock: vi.fn(),
  setModuleEnabledMock: vi.fn(),
}))

vi.mock('@/lib/modules/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/modules/store')>()
  return { ...actual, listModules: listModulesMock, setModuleEnabled: setModuleEnabledMock }
})

import { GET, POST } from './route'
import { ModuleStoreError } from '@/lib/modules/store'

const mutableEnv = process.env as Record<string, string | undefined>
const adminHeaders = { 'x-dev-user-id': 'admin', 'x-dev-user-roles': 'administrator' }

function req(method: string, body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/portal/admin/extensions', {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
}
const mod = { machineName: 'taxonomy', label: 'Taxonomia', description: '', category: 'Conteúdo', core: false, defaultEnabled: true, enabled: false }

describe('extensions', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    vi.clearAllMocks()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('GET 401 sem auth', async () => {
    expect((await GET(req('GET'))).status).toBe(401)
  })

  it('GET 200 lista módulos', async () => {
    listModulesMock.mockResolvedValueOnce([mod])
    const res = await GET(req('GET', undefined, adminHeaders))
    expect(res.status).toBe(200)
    expect((await res.json()).modules).toHaveLength(1)
  })

  it('POST 200 desabilita módulo', async () => {
    setModuleEnabledMock.mockResolvedValueOnce(mod)
    const res = await POST(req('POST', { machineName: 'taxonomy', enabled: false }, adminHeaders))
    expect(res.status).toBe(200)
    expect(setModuleEnabledMock).toHaveBeenCalledWith('taxonomy', false)
  })

  it('POST 400 body sem machineName/enabled', async () => {
    const res = await POST(req('POST', { machineName: 'taxonomy' }, adminHeaders))
    expect(res.status).toBe(400)
    expect(setModuleEnabledMock).not.toHaveBeenCalled()
  })

  it('POST 422 módulo core (ModuleStoreError)', async () => {
    setModuleEnabledMock.mockRejectedValueOnce(new ModuleStoreError('Módulo essencial não pode ser desativado.', 422))
    const res = await POST(req('POST', { machineName: 'catalog', enabled: false }, adminHeaders))
    expect(res.status).toBe(422)
  })

  it('POST 404 módulo desconhecido', async () => {
    setModuleEnabledMock.mockRejectedValueOnce(new ModuleStoreError('Módulo desconhecido.', 404))
    const res = await POST(req('POST', { machineName: 'fantasma', enabled: true }, adminHeaders))
    expect(res.status).toBe(404)
  })
})
