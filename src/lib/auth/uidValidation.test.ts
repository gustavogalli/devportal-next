import { describe, expect, it } from 'vitest'
import { isValidUid } from './uidValidation'

describe('isValidUid — F10/SEC-07 review fix', () => {
  it('aceita UUID v4 lowercase canônico', () => {
    expect(isValidUid('550e8400-e29b-41d4-a716-446655440000')).toBe(true)
    expect(isValidUid('f08918d4-1234-5678-9abc-def012345678')).toBe(true)
  })

  it('rejeita UUID maiúsculo (case-folding defense)', () => {
    expect(isValidUid('550E8400-E29B-41D4-A716-446655440000')).toBe(false)
  })

  it('rejeita UUID sem hifens', () => {
    expect(isValidUid('550e8400e29b41d4a716446655440000')).toBe(false)
  })

  it('aceita Drupal numeric uid (1-10 dígitos)', () => {
    expect(isValidUid('1')).toBe(true)
    expect(isValidUid('42')).toBe(true)
    expect(isValidUid('1234567890')).toBe(true)
  })

  it('rejeita numeric uid começando com 0', () => {
    expect(isValidUid('012')).toBe(false)
  })

  it('rejeita numeric uid com 11+ dígitos', () => {
    expect(isValidUid('12345678901')).toBe(false)
  })

  it('rejeita underscore (UUID Drupal não usa _)', () => {
    expect(isValidUid('abc_def')).toBe(false)
    expect(isValidUid('550e8400_e29b_41d4_a716_446655440000')).toBe(false)
  })

  it('rejeita path traversal patterns', () => {
    expect(isValidUid('../etc/passwd')).toBe(false)
    expect(isValidUid('..')).toBe(false)
    expect(isValidUid('../')).toBe(false)
  })

  it('rejeita string vazia', () => {
    expect(isValidUid('')).toBe(false)
  })

  it('rejeita string > 36 chars', () => {
    expect(isValidUid('a'.repeat(37))).toBe(false)
  })

  it('rejeita whitespace/control chars', () => {
    expect(isValidUid(' 550e8400-e29b-41d4-a716-446655440000 ')).toBe(false)
    expect(isValidUid('550e8400-e29b-41d4-a716-446655440000\n')).toBe(false)
  })

  it('rejeita symbol/punctuation injection', () => {
    expect(isValidUid("550e8400'; DROP TABLE users;--")).toBe(false)
    expect(isValidUid('<script>')).toBe(false)
  })

  it('aceita uid=1 (Drupal superuser comum em HML)', () => {
    expect(isValidUid('1')).toBe(true)
  })
})
