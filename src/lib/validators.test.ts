import { describe, expect, it } from 'vitest'
import {
  isValidAppPath,
  isValidConsumerKey,
  isValidNid,
  isValidSlug,
} from './validators'

describe('isValidNid (Wave 9.1 — shared)', () => {
  it('aceita dígitos até 10 chars', () => {
    expect(isValidNid('1')).toBe(true)
    expect(isValidNid('42')).toBe(true)
    expect(isValidNid('1234567890')).toBe(true)
  })
  it('REJEITA não-numérico', () => {
    expect(isValidNid('abc')).toBe(false)
    expect(isValidNid('1a')).toBe(false)
    expect(isValidNid('')).toBe(false)
  })
  it('REJEITA > 10 dígitos (overflow Drupal SERIAL)', () => {
    expect(isValidNid('12345678901')).toBe(false)
  })
})

describe('isValidAppPath', () => {
  it('aceita alfanum + ._-', () => {
    expect(isValidAppPath('my-app_v2.0')).toBe(true)
  })
  it('REJEITA espaço (Wave 7.1.1 fix)', () => {
    expect(isValidAppPath('my app')).toBe(false)
  })
})

describe('isValidConsumerKey', () => {
  it('aceita keys longas', () => {
    expect(isValidConsumerKey('a'.repeat(128))).toBe(true)
  })
  it('REJEITA > 128', () => {
    expect(isValidConsumerKey('a'.repeat(129))).toBe(false)
  })
})

describe('isValidSlug', () => {
  it('aceita slugs lowercase com /', () => {
    expect(isValidSlug('vinc-fhir-delivery')).toBe(true)
    expect(isValidSlug('apis/v1/users')).toBe(true)
  })
  it('REJEITA maiúsculas', () => {
    expect(isValidSlug('Token-Service')).toBe(false)
  })
  it('REJEITA espaços', () => {
    expect(isValidSlug('com espaço')).toBe(false)
  })
})
