import { describe, expect, it } from 'vitest'
import { bool, str, strList, strListCompact, toList, toRecord, trimmed } from './coerce'

describe('str', () => {
  it('passa strings adiante', () => {
    expect(str('abc')).toBe('abc')
  })
  it('converte números finitos', () => {
    expect(str(42)).toBe('42')
    expect(str(0)).toBe('0')
  })
  it('descarta números não finitos', () => {
    expect(str(NaN)).toBe('')
    expect(str(Infinity)).toBe('')
  })
  it('mapeia booleanos para 1 / vazio', () => {
    expect(str(true)).toBe('1')
    expect(str(false)).toBe('')
  })
  it('retorna vazio para null/undefined/objetos/arrays', () => {
    expect(str(null)).toBe('')
    expect(str(undefined)).toBe('')
    expect(str({})).toBe('')
    expect(str([1])).toBe('')
  })
})

describe('trimmed', () => {
  it('apara espaços', () => {
    expect(trimmed('  oi  ')).toBe('oi')
    expect(trimmed(null)).toBe('')
  })
})

describe('bool', () => {
  it('respeita booleanos', () => {
    expect(bool(true)).toBe(true)
    expect(bool(false)).toBe(false)
  })
  it('trata 0/zero-string como falso', () => {
    expect(bool(0)).toBe(false)
    expect(bool('0')).toBe(false)
    expect(bool('')).toBe(false)
    expect(bool(1)).toBe(true)
    expect(bool('true')).toBe(true)
  })
  it('null/undefined são falsos', () => {
    expect(bool(null)).toBe(false)
    expect(bool(undefined)).toBe(false)
  })
  it('coleções vazias são falsas, não vazias verdadeiras', () => {
    expect(bool([])).toBe(false)
    expect(bool([1])).toBe(true)
    expect(bool({})).toBe(false)
    expect(bool({ a: 1 })).toBe(true)
  })
})

describe('toList', () => {
  it('passa arrays adiante', () => {
    expect(toList([1, 2])).toEqual([1, 2])
  })
  it('extrai valores de objetos', () => {
    expect(toList({ a: 1, b: 2 })).toEqual([1, 2])
  })
  it('embrulha escalares', () => {
    expect(toList('x')).toEqual(['x'])
  })
  it('ausência vira lista vazia', () => {
    expect(toList(null)).toEqual([])
    expect(toList(undefined)).toEqual([])
  })
})

describe('toRecord', () => {
  it('passa objetos planos adiante', () => {
    expect(toRecord({ a: 1 })).toEqual({ a: 1 })
  })
  it('arrays e escalares viram objeto vazio', () => {
    expect(toRecord([1, 2])).toEqual({})
    expect(toRecord('x')).toEqual({})
    expect(toRecord(null)).toEqual({})
  })
})

describe('strList', () => {
  it('coage cada item e preserva vazios', () => {
    expect(strList(['a', 1, true, null])).toEqual(['a', '1', '1', ''])
  })
})

describe('strListCompact', () => {
  it('descarta entradas vazias e zero-string', () => {
    expect(strListCompact(['a', '', '0', 'b'])).toEqual(['a', 'b'])
  })
})
