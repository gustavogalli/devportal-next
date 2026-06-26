import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from '@/lib/auth'
import type { SessionPayload } from '@/lib/auth/sessionPayload'

const { getCurrentUserMock, buildSessionPayloadMock } = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
  buildSessionPayloadMock: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ getCurrentUser: getCurrentUserMock }))
vi.mock('@/lib/auth/sessionPayload', () => ({
  buildSessionPayload: buildSessionPayloadMock,
}))

import { GET } from './route'

function req(headers: Record<string, string> = {}): Request {
  return new Request('http://internal/api/react-auth/session', { headers })
}

const authedUser: CurrentUser = {
  id: 'u1',
  email: 'u1@dasa.com.br',
  roles: ['authenticated'],
}

const authedPayload: SessionPayload = {
  authenticated: true,
  user: {
    uid: 1,
    email: 'u1@dasa.com.br',
    username: 'u1',
    displayName: 'u1',
    firstName: '',
    lastName: '',
    roles: ['authenticated'],
    partnerAccess: {
      enabled: false,
      approvalEnabled: false,
      emailNotificationsReady: false,
      fallbackMode: 'public',
      bypass: false,
      domain: 'dasa.com.br',
      partnerLabel: '',
      group: '',
      matchedRules: [],
      allowedProducts: [],
      allowedApiSlugs: [],
      message: '',
    },
  },
}

describe('GET /api/react-auth/session', () => {
  beforeEach(() => {
    getCurrentUserMock.mockReset()
    buildSessionPayloadMock.mockReset()
  })
  afterEach(() => {
    getCurrentUserMock.mockReset()
    buildSessionPayloadMock.mockReset()
  })

  it('sem sessão → 200 {authenticated:false, user:null}', async () => {
    getCurrentUserMock.mockResolvedValueOnce(null)
    buildSessionPayloadMock.mockResolvedValueOnce({ authenticated: false, user: null })

    const res = await GET(req({ 'x-request-id': 'rid-a' }))
    expect(res.status).toBe(200)
    expect(buildSessionPayloadMock).toHaveBeenCalledWith(null)
    await expect(res.json()).resolves.toEqual({ authenticated: false, user: null })
    expect(res.headers.get('x-request-id')).toBe('rid-a')
    expect(res.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate')
    expect(res.headers.get('set-cookie') ?? '').toContain('XSRF-TOKEN=')
  })

  it('com sessão → 200 com user e Secure no cookie em HTTPS (x-forwarded-proto)', async () => {
    getCurrentUserMock.mockResolvedValueOnce(authedUser)
    buildSessionPayloadMock.mockResolvedValueOnce(authedPayload)

    const res = await GET(req({ 'x-request-id': 'rid-b', 'x-forwarded-proto': 'https' }))
    expect(res.status).toBe(200)
    expect(buildSessionPayloadMock).toHaveBeenCalledWith(authedUser)
    const body = await res.json()
    expect(body.authenticated).toBe(true)
    expect(body.user.email).toBe('u1@dasa.com.br')
    expect(res.headers.get('set-cookie') ?? '').toContain('Secure')
  })

  it('gera x-request-id quando ausente', async () => {
    getCurrentUserMock.mockResolvedValueOnce(null)
    buildSessionPayloadMock.mockResolvedValueOnce({ authenticated: false, user: null })

    const res = await GET(req())
    expect(res.headers.get('x-request-id')).toBeTruthy()
  })
})
