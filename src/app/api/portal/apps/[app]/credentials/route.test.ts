import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Mocka só os services do appsService; mantém a classe AppsServiceError real
// (o handler faz `err instanceof AppsServiceError`).
const { createCredentialForUserAppMock, listCredentialsForUserAppMock } = vi.hoisted(() => ({
  createCredentialForUserAppMock: vi.fn(),
  listCredentialsForUserAppMock: vi.fn(),
}))
vi.mock('@/lib/appsService', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/appsService')>()
  return {
    ...actual,
    createCredentialForUserApp: createCredentialForUserAppMock,
    listCredentialsForUserApp: listCredentialsForUserAppMock,
  }
})

import { POST } from './route'
import { AppsServiceError } from '@/lib/appsService'

const mutableEnv = process.env as Record<string, string | undefined>
const authHeaders = { 'x-dev-user-id': 'dev1' }

function postReq(headers: Record<string, string> = authHeaders): Request {
  return new Request('http://localhost/api/portal/apps/my-app/credentials', {
    method: 'POST',
    headers,
  })
}

function ctx(app: string): { params: Promise<{ app: string }> } {
  return { params: Promise.resolve({ app }) }
}

describe('POST /api/portal/apps/[app]/credentials (createCredential)', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    createCredentialForUserAppMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })
  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })

  it('401 sem auth', async () => {
    const res = await POST(postReq({}), ctx('my-app'))
    expect(res.status).toBe(401)
    expect(createCredentialForUserAppMock).not.toHaveBeenCalled()
  })

  it('400 quando o identificador de app é inválido', async () => {
    const res = await POST(postReq(), ctx('in val!d'))
    expect(res.status).toBe(400)
    expect(createCredentialForUserAppMock).not.toHaveBeenCalled()
  })

  it('413 quando o body excede o cap', async () => {
    const req = new Request('http://localhost/api/portal/apps/my-app/credentials', {
      method: 'POST',
      headers: { ...authHeaders, 'content-length': String(20 * 1024) },
    })
    const res = await POST(req, ctx('my-app'))
    expect(res.status).toBe(413)
    expect(createCredentialForUserAppMock).not.toHaveBeenCalled()
  })

  it('201 gera a credencial e devolve o app inteiro', async () => {
    createCredentialForUserAppMock.mockResolvedValueOnce({
      id: 'app-1',
      name: 'My App',
      credentials: [{ consumerKey: 'k1' }, { consumerKey: 'k2' }],
    })
    const res = await POST(postReq(), ctx('my-app'))
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.credentials).toHaveLength(2)
    expect(createCredentialForUserAppMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'dev1' }),
      'my-app',
    )
    expect(res.headers.get('x-request-id')).toBeTruthy()
    // APPS-RESPONSE-XSRF-NOSTORE: emite cookie XSRF + no-store.
    expect(res.headers.get('set-cookie')).toContain('XSRF-TOKEN=')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('422 propaga AppsServiceError (sem produtos a herdar)', async () => {
    createCredentialForUserAppMock.mockRejectedValueOnce(
      new AppsServiceError('O app nao possui produtos para gerar uma nova credencial.', 422),
    )
    const res = await POST(postReq(), ctx('my-app'))
    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.message).toContain('nova credencial')
  })

  it('409 propaga AppsServiceError (produtos não mais self-service)', async () => {
    createCredentialForUserAppMock.mockRejectedValueOnce(
      new AppsServiceError('Os produtos do app nao estao mais disponiveis para autosservico.', 409),
    )
    const res = await POST(postReq(), ctx('my-app'))
    expect(res.status).toBe(409)
  })

  it('404 quando o Apigee retorna app inexistente', async () => {
    createCredentialForUserAppMock.mockRejectedValueOnce(
      Object.assign(new Error('not found'), { response: { status: 404 } }),
    )
    const res = await POST(postReq(), ctx('ghost'))
    expect(res.status).toBe(404)
  })

  it('502 para falha genérica de upstream', async () => {
    createCredentialForUserAppMock.mockRejectedValueOnce(
      Object.assign(new Error('boom'), { response: { status: 500 } }),
    )
    const res = await POST(postReq(), ctx('my-app'))
    expect(res.status).toBe(502)
  })
})
