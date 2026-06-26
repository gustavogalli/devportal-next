import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth/confirmService', () => ({ confirmPasswordReset: vi.fn() }))

import { POST } from './route'
import { confirmPasswordReset } from '@/lib/auth/confirmService'

const mock = vi.mocked(confirmPasswordReset)

function req(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/auth/reset-password', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'localhost', origin: 'http://localhost', ...headers },
    body: JSON.stringify(body),
  })
}

describe('POST /api/auth/reset-password', () => {
  beforeEach(() => mock.mockReset())

  it('403 cross-site (CSRF) sem chamar o serviço', async () => {
    const r = await POST(req({ token: 't', password: 'senhaForte123' }, { origin: 'https://evil.example' }))
    expect(r.status).toBe(403)
    expect(mock).not.toHaveBeenCalled()
  })

  it('400 sem token', async () => {
    const r = await POST(req({ password: 'abcdefgh' }))
    expect(r.status).toBe(400)
    expect(mock).not.toHaveBeenCalled()
  })

  it('422 senha curta', async () => {
    const r = await POST(req({ token: 't', password: 'curta' }))
    expect(r.status).toBe(422)
    expect(mock).not.toHaveBeenCalled()
  })

  it('422 para senha de 11 chars (abaixo do mínimo de 12, alinhado ao cadastro)', async () => {
    const r = await POST(req({ token: 't', password: 'umpouco1234' })) // 11 chars
    expect(r.status).toBe(422)
    expect(mock).not.toHaveBeenCalled()
  })

  it('200 quando redefine', async () => {
    mock.mockResolvedValueOnce({ ok: true })
    const r = await POST(req({ token: 't', password: 'senhaForte123' }))
    expect(r.status).toBe(200)
    expect(mock).toHaveBeenCalledWith('t', 'senhaForte123')
  })

  it('503 quando write-side gated', async () => {
    mock.mockResolvedValueOnce({ ok: false, code: 'UNAVAILABLE', message: 'Operação temporariamente indisponível.' })
    const r = await POST(req({ token: 't', password: 'senhaForte123' }))
    expect(r.status).toBe(503)
  })

  it('400 quando token inválido', async () => {
    mock.mockResolvedValueOnce({ ok: false, code: 'INVALID', message: 'Link inválido ou expirado.' })
    const r = await POST(req({ token: 't', password: 'senhaForte123' }))
    expect(r.status).toBe(400)
  })
})
