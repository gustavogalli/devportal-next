import { describe, expect, it } from 'vitest'
import { truncateForLog } from './logRedact'

describe('truncateForLog', () => {
  it('preserva 4 chars + mask por default', () => {
    expect(truncateForLog('AbcDef12345')).toBe('AbcD****')
  })

  // SEC-02 fix (review 2026-06-16): preservar 1º char para correlação operacional
  // em logs de audit. Antes mascarava completo p/ value.length <= keep — userIds
  // curtos ('alice', 'bob') ou IDs numéricos viravam '****' indistinguíveis.
  it('preserva 1º char quando string <= keep (correlação mínima)', () => {
    expect(truncateForLog('abc')).toBe('a****')
    expect(truncateForLog('1234')).toBe('1****')
  })

  it('value de exatamente 1 char preserva esse char', () => {
    expect(truncateForLog('x')).toBe('x****')
  })

  it('vazio retorna vazio (não polui log com ****)', () => {
    expect(truncateForLog('')).toBe('')
  })

  it('keep customizável', () => {
    expect(truncateForLog('AbcDef12345', 2)).toBe('Ab****')
  })
})
