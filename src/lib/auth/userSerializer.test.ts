import { describe, expect, it } from 'vitest'
import { serializeUserForAdmin } from './userSerializer'
import type { User } from '../userStoreTypes'

describe('serializeUserForAdmin — F3/SEC-04 defense-in-depth', () => {
  const baseUser: User = {
    id: 'u-1',
    email: 'alice@dasa.com.br',
    emailVerified: new Date('2026-06-16T12:00:00Z'),
    passwordHash: '$argon2id$secret-never-leak',
    firstName: 'Alice',
    lastName: 'Silva',
    roles: ['authenticated'],
    status: 'pending',
    createdAt: new Date('2026-06-15T10:00:00Z'),
    updatedAt: new Date('2026-06-15T10:00:00Z'),
  }

  it('inclui apenas campos da allowlist (sem passwordHash)', () => {
    const result = serializeUserForAdmin(baseUser)
    expect(Object.keys(result).sort()).toEqual(
      [
        'id',
        'email',
        'firstName',
        'lastName',
        'roles',
        'status',
        'emailVerified',
        'createdAt',
        'updatedAt',
      ].sort(),
    )
    // Verifica que não vaza passwordHash via duck-typing
    expect((result as unknown as Record<string, unknown>).passwordHash).toBeUndefined()
  })

  it('NUNCA expõe passwordHash mesmo em qualquer serialization', () => {
    const result = serializeUserForAdmin(baseUser)
    const json = JSON.stringify(result)
    expect(json).not.toContain('argon2id')
    expect(json).not.toContain('passwordHash')
    expect(json).not.toContain('secret-never-leak')
  })

  it('converte Date para ISO string', () => {
    const result = serializeUserForAdmin(baseUser)
    expect(result.emailVerified).toBe('2026-06-16T12:00:00.000Z')
    expect(result.createdAt).toBe('2026-06-15T10:00:00.000Z')
    expect(result.updatedAt).toBe('2026-06-15T10:00:00.000Z')
  })

  it('emailVerified=null preserva null', () => {
    const result = serializeUserForAdmin({ ...baseUser, emailVerified: null })
    expect(result.emailVerified).toBeNull()
  })

  it('preserva firstName/lastName null', () => {
    const result = serializeUserForAdmin({
      ...baseUser,
      firstName: null,
      lastName: null,
    })
    expect(result.firstName).toBeNull()
    expect(result.lastName).toBeNull()
  })
})
