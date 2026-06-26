import { describe, expect, it } from 'vitest'
import {
  MAX_SPEC_BYTES,
  mergeParameters,
  normalizeParameters,
  normalizeSchema,
  parseSpec,
  rawOperations,
  resolveLocalRef,
  schemaType,
  stringifyExample,
} from './parse'

describe('parseSpec', () => {
  it('parseia JSON', () => {
    expect(parseSpec('{"openapi":"3.0.0"}')).toEqual({ openapi: '3.0.0' })
  })
  it('parseia YAML', () => {
    expect(parseSpec('openapi: 3.0.0\ninfo:\n  title: X')).toEqual({
      openapi: '3.0.0',
      info: { title: 'X' },
    })
  })
  it('retorna null para vazio/nulo', () => {
    expect(parseSpec('')).toBeNull()
    expect(parseSpec(null)).toBeNull()
    expect(parseSpec(undefined)).toBeNull()
  })
  it('retorna null para malformado', () => {
    expect(parseSpec('{not valid')).toBeNull()
  })
  it('retorna null quando não resolve para objeto', () => {
    expect(parseSpec('- a\n- b')).toBeNull()
    expect(parseSpec('"apenas string"')).toBeNull()
  })
  it('lança quando excede o teto de tamanho', () => {
    const huge = 'x'.repeat(MAX_SPEC_BYTES + 1)
    expect(() => parseSpec(huge)).toThrow(/limite/)
  })
  it('rejeita bomba de aliases YAML (muitos aliases textuais)', () => {
    const refs = Array.from({ length: 200 }, () => '*a').join(',')
    const bomb = `a: &a "x"\nb: [${refs}]`
    expect(parseSpec(bomb)).toBeNull()
  })
})

describe('stringifyExample', () => {
  it('null/undefined viram null', () => {
    expect(stringifyExample(null)).toBeNull()
    expect(stringifyExample(undefined)).toBeNull()
  })
  it('strings passam direto', () => {
    expect(stringifyExample('oi')).toBe('oi')
  })
  it('objetos viram JSON identado', () => {
    expect(stringifyExample({ a: 1 })).toBe('{\n  "a": 1\n}')
  })
})

describe('schemaType', () => {
  it('usa type explícito', () => {
    expect(schemaType({ type: 'string' })).toBe('string')
  })
  it('detecta ref', () => {
    expect(schemaType({ $ref: '#/x' })).toBe('ref')
  })
  it('detecta composição', () => {
    expect(schemaType({ oneOf: [{}] })).toBe('oneOf')
  })
  it('default é object', () => {
    expect(schemaType({})).toBe('object')
  })
})

describe('resolveLocalRef', () => {
  const spec = { components: { schemas: { Pet: { type: 'object' } } } }
  it('resolve referência local', () => {
    expect(resolveLocalRef(spec, '#/components/schemas/Pet')).toEqual({ type: 'object' })
  })
  it('faz unescape de JSON pointer', () => {
    const s = { defs: { 'a/b~c': { value: 1 } } }
    expect(resolveLocalRef(s, '#/defs/a~1b~0c')).toEqual({ value: 1 })
  })
  it('null para ref externa', () => {
    expect(resolveLocalRef(spec, 'http://x/y')).toBeNull()
  })
  it('null para caminho inexistente', () => {
    expect(resolveLocalRef(spec, '#/components/schemas/Missing')).toBeNull()
  })
})

describe('normalizeSchema', () => {
  it('extrai campos básicos', () => {
    const node = normalizeSchema('Pet', {
      type: 'object',
      format: '',
      description: '  bicho  ',
      required: ['id'],
      enum: ['a', 'b'],
      nullable: true,
      deprecated: true,
      readOnly: true,
      writeOnly: false,
      example: { id: 1 },
    })
    expect(node.name).toBe('Pet')
    expect(node.type).toBe('object')
    expect(node.description).toBe('bicho')
    expect(node.required).toEqual(['id'])
    expect(node.enumValues).toEqual(['a', 'b'])
    expect(node.nullable).toBe(true)
    expect(node.deprecated).toBe(true)
    expect(node.readOnly).toBe(true)
    expect(node.writeOnly).toBe(false)
    expect(node.example).toBe('{\n  "id": 1\n}')
  })

  it('desce em properties', () => {
    const node = normalizeSchema('Pet', {
      type: 'object',
      properties: { name: { type: 'string' } },
    })
    expect(node.properties).toHaveLength(1)
    expect(node.properties[0]?.name).toBe('name')
    expect(node.properties[0]?.type).toBe('string')
  })

  it('resolve $ref local e preserva ref original', () => {
    const spec = { components: { schemas: { Pet: { type: 'object', properties: { id: { type: 'integer' } } } } } }
    const node = normalizeSchema('field', { $ref: '#/components/schemas/Pet' }, spec)
    expect(node.type).toBe('object')
    expect(node.ref).toBe('#/components/schemas/Pet')
    expect(node.properties[0]?.name).toBe('id')
  })

  it('overrides locais vencem o resolvido', () => {
    const spec = { components: { schemas: { Base: { type: 'object', description: 'base' } } } }
    const node = normalizeSchema('field', { $ref: '#/components/schemas/Base', description: 'override' }, spec)
    expect(node.description).toBe('override')
  })

  it('captura itemsRef/itemsType de arrays', () => {
    const node = normalizeSchema('list', {
      type: 'array',
      items: { $ref: '#/c/Pet', type: 'object' },
    })
    expect(node.itemsRef).toBe('#/c/Pet')
    expect(node.itemsType).toBe('object')
    expect(node.items?.name).toBe('list[]')
  })

  it('extrai composições', () => {
    const node = normalizeSchema('u', {
      oneOf: [{ type: 'string' }, { type: 'number' }],
    })
    expect(node.type).toBe('oneOf')
    expect(node.oneOf).toHaveLength(2)
    expect(node.oneOf[1]?.name).toBe('oneOf_1')
  })

  it('não entra em loop com refs circulares', () => {
    const spec = { components: { schemas: { Node: { type: 'object', properties: { child: { $ref: '#/components/schemas/Node' } } } } } }
    const node = normalizeSchema('root', { $ref: '#/components/schemas/Node' }, spec)
    expect(node.ref).toBe('#/components/schemas/Node')
    // child existe, mas a recursão para quando o ref se repete.
    expect(node.properties[0]?.name).toBe('child')
  })
})

describe('normalizeParameters', () => {
  it('ignora parâmetros sem name ou in', () => {
    const params = normalizeParameters([
      { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'sem-in' },
      { in: 'query' },
      'lixo',
    ])
    expect(params).toHaveLength(1)
    expect(params[0]?.name).toBe('id')
    expect(params[0]?.required).toBe(true)
    expect(params[0]?.schema?.type).toBe('string')
  })
})

describe('mergeParameters', () => {
  it('específicos sobrescrevem compartilhados por in:name', () => {
    const shared = normalizeParameters([{ name: 'id', in: 'path', required: false }])
    const specific = normalizeParameters([{ name: 'id', in: 'path', required: true }])
    const merged = mergeParameters(shared, specific)
    expect(merged).toHaveLength(1)
    expect(merged[0]?.required).toBe(true)
  })
  it('mantém parâmetros distintos', () => {
    const shared = normalizeParameters([{ name: 'a', in: 'query' }])
    const specific = normalizeParameters([{ name: 'a', in: 'header' }])
    expect(mergeParameters(shared, specific)).toHaveLength(2)
  })
})

describe('rawOperations', () => {
  it('coleta só métodos HTTP válidos', () => {
    const spec = {
      paths: {
        '/pets': {
          get: { operationId: 'list' },
          post: { operationId: 'create' },
          parameters: [{ name: 'x', in: 'query' }],
        },
        '/health': { get: { operationId: 'health' } },
      },
    }
    const ops = rawOperations(spec)
    expect(ops).toHaveLength(3)
    expect(ops.map((o) => o.operationId)).toEqual(['list', 'create', 'health'])
  })
})
