import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Mocka só os services do appsService; mantém AppsServiceError + os schemas Zod
// reais (o handler faz `err instanceof AppsServiceError` e valida com
// `updateAppBodySchema`).
const { getAppForUserMock, updateAppForUserMock, deleteAppForUserMock } = vi.hoisted(() => ({
  getAppForUserMock: vi.fn(),
  updateAppForUserMock: vi.fn(),
  deleteAppForUserMock: vi.fn(),
}))
vi.mock('@/lib/appsService', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/appsService')>()
  return {
    ...actual,
    getAppForUser: getAppForUserMock,
    updateAppForUser: updateAppForUserMock,
    deleteAppForUser: deleteAppForUserMock,
  }
})

import { DELETE, GET, PUT } from './route'
import { AppsServiceError } from '@/lib/appsService'

const mutableEnv = process.env as Record<string, string | undefined>
const authHeaders = { 'x-dev-user-id': 'dev1' }

function ctx(app: string): { params: Promise<{ app: string }> } {
  return { params: Promise.resolve({ app }) }
}

function getReq(headers: Record<string, string> = authHeaders): Request {
  return new Request('http://localhost/api/portal/apps/my-app', { method: 'GET', headers })
}

function putReq(body: unknown, headers: Record<string, string> = authHeaders): Request {
  return new Request('http://localhost/api/portal/apps/my-app', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function deleteReq(headers: Record<string, string> = authHeaders): Request {
  return new Request('http://localhost/api/portal/apps/my-app', { method: 'DELETE', headers })
}

const originalNodeEnv = process.env.NODE_ENV
beforeEach(() => {
  getAppForUserMock.mockReset()
  updateAppForUserMock.mockReset()
  deleteAppForUserMock.mockReset()
  mutableEnv.NODE_ENV = 'development'
})
afterEach(() => {
  mutableEnv.NODE_ENV = originalNodeEnv
})

describe('GET /api/portal/apps/[app]', () => {
  it('401 sem auth', async () => {
    const res = await GET(getReq({}), ctx('my-app'))
    expect(res.status).toBe(401)
    expect(getAppForUserMock).not.toHaveBeenCalled()
  })

  it('400 quando o identificador de app é inválido', async () => {
    const res = await GET(getReq(), ctx('in val!d'))
    expect(res.status).toBe(400)
    expect(getAppForUserMock).not.toHaveBeenCalled()
  })

  it('200 devolve o app', async () => {
    getAppForUserMock.mockResolvedValueOnce({ id: 'app-1', name: 'My App', credentials: [] })
    const res = await GET(getReq(), ctx('my-app'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.name).toBe('My App')
    expect(res.headers.get('x-request-id')).toBeTruthy()
  })

  it('404 quando o app não existe', async () => {
    getAppForUserMock.mockRejectedValueOnce(
      Object.assign(new Error('not found'), { response: { status: 404 } }),
    )
    const res = await GET(getReq(), ctx('ghost'))
    expect(res.status).toBe(404)
  })

  it('502 para falha genérica de upstream', async () => {
    getAppForUserMock.mockRejectedValueOnce(
      Object.assign(new Error('boom'), { response: { status: 500 } }),
    )
    const res = await GET(getReq(), ctx('my-app'))
    expect(res.status).toBe(502)
  })
})

describe('PUT /api/portal/apps/[app] (editar app — name/callback)', () => {
  it('401 sem auth', async () => {
    const res = await PUT(putReq({ name: 'Novo' }, {}), ctx('my-app'))
    expect(res.status).toBe(401)
    expect(updateAppForUserMock).not.toHaveBeenCalled()
  })

  it('400 quando o identificador de app é inválido', async () => {
    const res = await PUT(putReq({ name: 'Novo' }), ctx('in val!d'))
    expect(res.status).toBe(400)
    expect(updateAppForUserMock).not.toHaveBeenCalled()
  })

  it('413 quando o body excede o cap', async () => {
    const res = await PUT(
      putReq({ name: 'Novo' }, { ...authHeaders, 'content-length': String(20 * 1024) }),
      ctx('my-app'),
    )
    expect(res.status).toBe(413)
    expect(updateAppForUserMock).not.toHaveBeenCalled()
  })

  it('400 quando o body não é JSON válido', async () => {
    const res = await PUT(putReq('{ not json', authHeaders), ctx('my-app'))
    expect(res.status).toBe(400)
    expect(updateAppForUserMock).not.toHaveBeenCalled()
  })

  it('422 quando o body falha na validação (callbackUrl inválida)', async () => {
    const res = await PUT(putReq({ callbackUrl: 'not-a-url' }), ctx('my-app'))
    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.errors?.callbackUrl).toBeTruthy()
    expect(updateAppForUserMock).not.toHaveBeenCalled()
  })

  it('422 rejeita campos extras (.strict)', async () => {
    const res = await PUT(putReq({ name: 'Novo', hacker: 1 }), ctx('my-app'))
    expect(res.status).toBe(422)
    expect(updateAppForUserMock).not.toHaveBeenCalled()
  })

  it('200 edita nome + callback e devolve o app atualizado', async () => {
    updateAppForUserMock.mockResolvedValueOnce({
      id: 'app-1',
      name: 'Novo-Nome',
      callbackUrl: 'https://app.dasa.com.br/cb',
      credentials: [],
    })
    const res = await PUT(
      putReq({ name: 'Novo-Nome', callbackUrl: 'https://app.dasa.com.br/cb' }),
      ctx('my-app'),
    )
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.name).toBe('Novo-Nome')
    expect(body.callbackUrl).toBe('https://app.dasa.com.br/cb')
    expect(updateAppForUserMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'dev1' }),
      'my-app',
      expect.objectContaining({ name: 'Novo-Nome', callbackUrl: 'https://app.dasa.com.br/cb' }),
    )
    expect(res.headers.get('x-request-id')).toBeTruthy()
  })

  it('propaga AppsServiceError com o statusCode (ex.: 403 produto não liberado)', async () => {
    updateAppForUserMock.mockRejectedValueOnce(
      new AppsServiceError('Algum produto selecionado nao esta liberado.', 403, {
        apiProducts: 'p2',
      }),
    )
    const res = await PUT(putReq({ apiProducts: ['p2'] }), ctx('my-app'))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.errors?.apiProducts).toBe('p2')
  })

  it('404 quando o Apigee retorna app inexistente', async () => {
    updateAppForUserMock.mockRejectedValueOnce(
      Object.assign(new Error('not found'), { response: { status: 404 } }),
    )
    const res = await PUT(putReq({ name: 'Novo' }), ctx('ghost'))
    expect(res.status).toBe(404)
  })

  it('502 para falha genérica de upstream', async () => {
    updateAppForUserMock.mockRejectedValueOnce(
      Object.assign(new Error('boom'), { response: { status: 500 } }),
    )
    const res = await PUT(putReq({ name: 'Novo' }), ctx('my-app'))
    expect(res.status).toBe(502)
  })
})

describe('DELETE /api/portal/apps/[app]', () => {
  it('401 sem auth', async () => {
    const res = await DELETE(deleteReq({}), ctx('my-app'))
    expect(res.status).toBe(401)
    expect(deleteAppForUserMock).not.toHaveBeenCalled()
  })

  it('400 quando o identificador de app é inválido', async () => {
    const res = await DELETE(deleteReq(), ctx('in val!d'))
    expect(res.status).toBe(400)
    expect(deleteAppForUserMock).not.toHaveBeenCalled()
  })

  it('204 remove o app', async () => {
    deleteAppForUserMock.mockResolvedValueOnce(undefined)
    const res = await DELETE(deleteReq(), ctx('my-app'))
    expect(res.status).toBe(204)
    expect(deleteAppForUserMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'dev1' }),
      'my-app',
    )
    expect(res.headers.get('x-request-id')).toBeTruthy()
  })

  it('404 quando o app não existe', async () => {
    deleteAppForUserMock.mockRejectedValueOnce(
      Object.assign(new Error('not found'), { response: { status: 404 } }),
    )
    const res = await DELETE(deleteReq(), ctx('ghost'))
    expect(res.status).toBe(404)
  })

  it('502 para falha genérica de upstream', async () => {
    deleteAppForUserMock.mockRejectedValueOnce(
      Object.assign(new Error('boom'), { response: { status: 500 } }),
    )
    const res = await DELETE(deleteReq(), ctx('my-app'))
    expect(res.status).toBe(502)
  })
})
