import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import bcrypt from 'bcryptjs'
import {
  detectHashAlgorithm,
  hashPassword,
  verifyPassword,
} from './passwordHash'
import { __resetEnvForTests } from './env'

const mutableEnv = process.env as Record<string, string | undefined>

describe('passwordHash (Phase 5 Wave 11 V3)', () => {
  beforeEach(() => {
    __resetEnvForTests()
    mutableEnv.NODE_ENV = 'development'
    mutableEnv.ARGON2_MEMORY_COST = '12' // fast tests
    mutableEnv.ARGON2_TIME_COST = '2'
    mutableEnv.ARGON2_PARALLELISM = '1'
  })

  afterEach(() => {
    __resetEnvForTests()
    delete mutableEnv.ARGON2_MEMORY_COST
    delete mutableEnv.ARGON2_TIME_COST
    delete mutableEnv.ARGON2_PARALLELISM
  })

  describe('detectHashAlgorithm', () => {
    it('detecta argon2id', () => {
      expect(detectHashAlgorithm('$argon2id$v=19$m=65536,t=2,p=1$YWFhYWFhYWE$xxx')).toBe('argon2id')
    })

    it('detecta argon2i/argon2d como argon2id family', () => {
      expect(detectHashAlgorithm('$argon2i$v=19$...')).toBe('argon2id')
      expect(detectHashAlgorithm('$argon2d$v=19$...')).toBe('argon2id')
    })

    it('detecta bcrypt $2y$ (Drupal 10)', () => {
      expect(detectHashAlgorithm('$2y$10$abc.def.ghi.jkl')).toBe('bcrypt')
    })

    it('detecta bcrypt $2a$/$2b$', () => {
      expect(detectHashAlgorithm('$2a$10$xxx')).toBe('bcrypt')
      expect(detectHashAlgorithm('$2b$10$xxx')).toBe('bcrypt')
    })

    it('detecta phpass $S$ (Drupal 7-9 legacy)', () => {
      expect(detectHashAlgorithm('$S$Daabcdefgh.ijklmnopqr')).toBe('phpass')
    })

    it('retorna null para hash desconhecido / vazio', () => {
      expect(detectHashAlgorithm('')).toBeNull()
      expect(detectHashAlgorithm('not-a-hash')).toBeNull()
      expect(detectHashAlgorithm('plain text password')).toBeNull()
    })
  })

  describe('hashPassword + verifyPassword (argon2id)', () => {
    it('hash retorna formato argon2id', async () => {
      const h = await hashPassword('StrongPass123!')
      expect(h).toMatch(/^\$argon2id\$/)
    })

    it('verify retorna valid=true para senha correta + needsRehash=false', async () => {
      const h = await hashPassword('StrongPass123!')
      const r = await verifyPassword(h, 'StrongPass123!')
      expect(r).toEqual({ valid: true, needsRehash: false })
    })

    it('verify retorna valid=false para senha errada', async () => {
      const h = await hashPassword('StrongPass123!')
      const r = await verifyPassword(h, 'WrongPass')
      expect(r.valid).toBe(false)
    })
  })

  describe('Drupal bcrypt $2y$ compatibility', () => {
    it('valida hash bcrypt $2y$ (Drupal 10 default)', async () => {
      // Gera hash bcrypt no formato Drupal usa
      const drupalHash = await bcrypt.hash('UserPassword123', 10)
      // Drupal usa $2y$ — bcryptjs usa $2a$ por default. Para test, forçamos $2y$.
      const forcedY = drupalHash.replace(/^\$2[ab]\$/, '$2y$')
      const r = await verifyPassword(forcedY, 'UserPassword123')
      expect(r.valid).toBe(true)
      expect(r.needsRehash).toBe(true) // legacy → flag for migration to argon2
    })

    it('rejeita senha errada em hash bcrypt', async () => {
      const drupalHash = await bcrypt.hash('UserPassword123', 10)
      const r = await verifyPassword(drupalHash, 'WrongPass')
      expect(r.valid).toBe(false)
      expect(r.needsRehash).toBe(false)
    })
  })

  describe('phpass $S$ (Drupal legacy)', () => {
    it('lança LegacyHashError com código LEGACY_HASH_RESET_REQUIRED', async () => {
      const { LegacyHashError } = await import('./passwordHash')
      await expect(
        verifyPassword('$S$Daabcdefgh.ijklmnopqr', 'anything'),
      ).rejects.toBeInstanceOf(LegacyHashError)
    })

    it('LegacyHashError tem code LEGACY_HASH_RESET_REQUIRED + name', async () => {
      const { LegacyHashError } = await import('./passwordHash')
      try {
        await verifyPassword('$S$Daabcdefgh.ijklmnopqr', 'pass')
      } catch (err) {
        expect(err).toBeInstanceOf(LegacyHashError)
        const legacy = err as InstanceType<typeof LegacyHashError>
        expect(legacy.code).toBe('LEGACY_HASH_RESET_REQUIRED')
        expect(legacy.name).toBe('LegacyHashError')
        expect(legacy.message).toMatch(/Drupal legacy/i)
      }
    })
  })

  describe('edge cases', () => {
    it('retorna valid=false para hash vazio', async () => {
      expect(await verifyPassword('', 'pass')).toEqual({ valid: false, needsRehash: false })
    })

    it('retorna valid=false para senha vazia', async () => {
      const h = await hashPassword('x')
      expect(await verifyPassword(h, '')).toEqual({ valid: false, needsRehash: false })
    })

    it('retorna valid=false para hash mal-formed', async () => {
      expect(await verifyPassword('not-a-hash', 'pass')).toEqual({
        valid: false,
        needsRehash: false,
      })
    })
  })
})
