import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth/confirmService', () => ({ confirmEmailVerification: vi.fn() }))

import { POST } from './route'
import { confirmEmailVerification } from '@/lib/auth/confirmService'

const mock = vi.mocked(confirmEmailVerification)

function req(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/auth/verify-email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'localhost', origin: 'http://localhost', ...headers },
    body: JSON.stringify(body),
  })
}

describe('POST /api/auth/verify-email', () => {
  beforeEach(() => mock.mockReset())

  it('403 cross-site (CSRF) sem chamar o serviço', async () => {
    const r = await POST(req({ token: 'abc' }, { origin: 'https://evil.example' }))
    expect(r.status).toBe(403)
    expect(mock).not.toHaveBeenCalled()
  })

  it('400 sem token (não chama o serviço)', async () => {
    const r = await POST(req({}))
    expect(r.status).toBe(400)
    expect(mock).not.toHaveBeenCalled()
  })

  it('200 quando verifica', async () => {
    mock.mockResolvedValueOnce({ ok: true })
    const r = await POST(req({ token: 'abc' }))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ verified: true })
    expect(mock).toHaveBeenCalledWith('abc')
  })

  it('503 quando write-side gated (UNAVAILABLE)', async () => {
    mock.mockResolvedValueOnce({ ok: false, code: 'UNAVAILABLE', message: 'Operação temporariamente indisponível.' })
    const r = await POST(req({ token: 'abc' }))
    expect(r.status).toBe(503)
  })

  it('400 quando token inválido', async () => {
    mock.mockResolvedValueOnce({ ok: false, code: 'INVALID', message: 'Link inválido ou expirado.' })
    const r = await POST(req({ token: 'abc' }))
    expect(r.status).toBe(400)
  })
})
