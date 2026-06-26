import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Mantém a classe AppsServiceError real (o handler faz `instanceof`).
const { revokeCredentialForUserAppMock } = vi.hoisted(() => ({
  revokeCredentialForUserAppMock: vi.fn(),
}))
vi.mock('@/lib/appsService', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/appsService')>()
  return { ...actual, revokeCredentialForUserApp: revokeCredentialForUserAppMock }
})

import { POST } from './route'
import { AppsServiceError } from '@/lib/appsService'

const authHeaders = { 'x-dev-user-id': 'dev1' }
const mutableEnv = process.env as Record<string, string | undefined>

function postReq(headers: Record<string, string> = authHeaders): Request {
  return new Request('http://localhost/api/portal/apps/my-app/credentials/k1/revoke', {
    method: 'POST',
    headers,
  })
}
function ctx(app: string, key: string): { params: Promise<{ app: string; key: string }> } {
  return { params: Promise.resolve({ app, key }) }
}

describe('POST /api/portal/apps/[app]/credentials/[key]/revoke', () => {
  const originalNodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    revokeCredentialForUserAppMock.mockReset()
    mutableEnv.NODE_ENV = 'development'
  })

  it('200 revoga e emite cookie XSRF + no-store', async () => {
    revokeCredentialForUserAppMock.mockResolvedValueOnce({
      consumerKey: 'k1',
      status: 'revoked',
      apiProducts: [],
    })
    const res = await POST(postReq(), ctx('my-app', 'k1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toContain('XSRF-TOKEN=')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('404 quando o guard de posse lança AppsServiceError', async () => {
    revokeCredentialForUserAppMock.mockRejectedValueOnce(
      new AppsServiceError('Credencial nao encontrada.', 404),
    )
    const res = await POST(postReq(), ctx('my-app', 'ghost'))
    expect(res.status).toBe(404)
  })

  it('401 sem auth', async () => {
    const res = await POST(postReq({}), ctx('my-app', 'k1'))
    expect(res.status).toBe(401)
    expect(revokeCredentialForUserAppMock).not.toHaveBeenCalled()
  })

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv
  })
})
