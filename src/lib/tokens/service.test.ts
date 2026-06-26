import { beforeEach, describe, expect, it } from 'vitest'
import { InMemoryTokenStore } from './inMemory'
import { consumeToken, hashToken, issueToken } from './service'
import { TokenServiceError } from './types'

describe('Token service (Wave 11.1.1)', () => {
  let store: InMemoryTokenStore
  const now = new Date('2026-06-16T12:00:00Z')

  beforeEach(() => {
    store = new InMemoryTokenStore()
  })

  describe('issueToken()', () => {
    it('gera raw token URL-safe (base64url, sem padding, ≥40 chars)', async () => {
      const r = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 3_600_000, now },
        store,
      )
      expect(r.rawToken).toMatch(/^[A-Za-z0-9_-]+$/)
      expect(r.rawToken.length).toBeGreaterThanOrEqual(40)
      expect(r.rawToken).not.toContain('=') // base64url sem padding
    })

    it('expiresAt = now + ttlMs', async () => {
      const r = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 3_600_000, now },
        store,
      )
      expect(r.expiresAt.getTime()).toBe(now.getTime() + 3_600_000)
    })

    it('persiste APENAS hash do token (não raw) no store', async () => {
      const r = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 3_600_000, now },
        store,
      )
      // O store deve achar pelo hash, mas NÃO pelo raw
      const byHash = await store.findValid({
        purpose: 'email_verify',
        tokenHash: hashToken(r.rawToken),
        now,
      })
      expect(byHash?.userId).toBe('u1')

      const byRaw = await store.findValid({
        purpose: 'email_verify',
        tokenHash: r.rawToken, // raw NÃO deve bater
        now,
      })
      expect(byRaw).toBeNull()
    })

    it('múltiplas issues geram raw tokens diferentes (entropia)', async () => {
      const r1 = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 3_600_000, now },
        store,
      )
      const r2 = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 3_600_000, now },
        store,
      )
      expect(r1.rawToken).not.toBe(r2.rawToken)
    })

    it('TTL inválido (≤0) é rejeitado', async () => {
      await expect(
        issueToken(
          { userId: 'u1', purpose: 'email_verify', ttlMs: 0, now },
          store,
        ),
      ).rejects.toThrow()
      await expect(
        issueToken(
          { userId: 'u1', purpose: 'email_verify', ttlMs: -1, now },
          store,
        ),
      ).rejects.toThrow()
    })
  })

  describe('consumeToken()', () => {
    it('happy path — token válido retorna userId + marca usado', async () => {
      const r = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 3_600_000, now },
        store,
      )
      const consumed = await consumeToken(
        { rawToken: r.rawToken, purpose: 'email_verify', now },
        store,
      )
      expect(consumed.userId).toBe('u1')

      // Segundo consume deve falhar (já usado)
      await expect(
        consumeToken(
          { rawToken: r.rawToken, purpose: 'email_verify', now },
          store,
        ),
      ).rejects.toMatchObject({
        name: 'TokenServiceError',
        code: 'ALREADY_USED',
      })
    })

    it('token expirado → EXPIRED', async () => {
      const r = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 1000, now },
        store,
      )
      const later = new Date(now.getTime() + 2000) // depois do TTL
      await expect(
        consumeToken(
          { rawToken: r.rawToken, purpose: 'email_verify', now: later },
          store,
        ),
      ).rejects.toMatchObject({ code: 'EXPIRED' })
    })

    it('token inexistente → INVALID_TOKEN', async () => {
      await expect(
        consumeToken(
          {
            rawToken: 'tokeninexistente_padding_padding_padding_xx',
            purpose: 'email_verify',
            now,
          },
          store,
        ),
      ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
    })

    it('token correto mas purpose diferente → INVALID_TOKEN (defesa)', async () => {
      const r = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 3_600_000, now },
        store,
      )
      await expect(
        consumeToken(
          { rawToken: r.rawToken, purpose: 'password_reset', now },
          store,
        ),
      ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
    })

    it('replay protection — markUsed retorna false em segunda chamada (race)', async () => {
      const r = await issueToken(
        { userId: 'u1', purpose: 'email_verify', ttlMs: 3_600_000, now },
        store,
      )
      // Simular race: 2 chamadas paralelas
      const [a, b] = await Promise.allSettled([
        consumeToken({ rawToken: r.rawToken, purpose: 'email_verify', now }, store),
        consumeToken({ rawToken: r.rawToken, purpose: 'email_verify', now }, store),
      ])
      const fulfilled = [a, b].filter((x) => x.status === 'fulfilled')
      const rejected = [a, b].filter((x) => x.status === 'rejected')
      expect(fulfilled).toHaveLength(1)
      expect(rejected).toHaveLength(1)
      expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
        TokenServiceError,
      )
    })

    it('token vazio ou null → INVALID_TOKEN', async () => {
      await expect(
        consumeToken({ rawToken: '', purpose: 'email_verify', now }, store),
      ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
    })
  })

  describe('hashToken()', () => {
    it('SHA-256 hex deterministic', () => {
      expect(hashToken('abc')).toBe(hashToken('abc'))
      expect(hashToken('abc').length).toBe(64)
      expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/)
    })

    it('inputs diferentes → hashes diferentes', () => {
      expect(hashToken('abc')).not.toBe(hashToken('abd'))
    })
  })
})
