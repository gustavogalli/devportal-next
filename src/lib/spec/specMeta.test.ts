import { describe, expect, it } from 'vitest'
import { buildSpecMeta, emptySpecMeta, parseSpecMeta } from './specMeta'

const yamlSpec = `
openapi: 3.0.0
info:
  title: Pets
  version: 2.1.0
servers:
  - url: https://api.x
paths:
  /pets:
    get:
      operationId: listPets
      summary: Lista
      tags: [pets]
      responses:
        '200':
          description: ok
webhooks:
  newPet:
    post:
      operationId: onNewPet
      responses:
        '200':
          description: ok
`

describe('buildSpecMeta', () => {
  it('null retorna metadado vazio com gate reprovado', () => {
    const meta = buildSpecMeta(null)
    expect(meta).toEqual(emptySpecMeta())
    expect(meta.qualityGate.status).toBe('fail')
    expect(meta.restQuality.status).toBe('missing')
    expect(meta.operations).toEqual([])
  })

  it('monta o spec_meta completo', () => {
    const meta = buildSpecMeta({
      openapi: '3.0.0',
      info: { title: 'Pets', version: '2.1.0' },
      servers: [{ url: 'https://api.x' }],
      paths: { '/pets': { get: { operationId: 'listPets', responses: { '200': { description: 'ok' } } } } },
    })
    expect(meta.openapi).toBe('3.0.0')
    expect(meta.version).toBe('2.1.0')
    expect(meta.servers).toHaveLength(1)
    expect(meta.operations).toHaveLength(1)
    expect(meta.operations[0]?.operationId).toBe('listPets')
    expect(meta.restQuality.total).toBe(14)
    expect(meta.qualityGate.total).toBe(9)
  })

  it('deriva openapi de swagger 2.0', () => {
    const meta = buildSpecMeta({ swagger: '2.0', host: 'api.x', paths: {} })
    expect(meta.openapi).toBe('2.0')
    expect(meta.servers).toHaveLength(1)
  })
})

describe('parseSpecMeta', () => {
  it('parseia YAML e monta o metadado', () => {
    const meta = parseSpecMeta(yamlSpec)
    expect(meta.openapi).toBe('3.0.0')
    expect(meta.version).toBe('2.1.0')
    expect(meta.operations.map((o) => o.operationId)).toEqual(['listPets'])
    expect(meta.webhooks.map((w) => w.name)).toEqual(['newPet'])
  })

  it('entrada vazia/nula retorna metadado vazio', () => {
    expect(parseSpecMeta('')).toEqual(emptySpecMeta())
    expect(parseSpecMeta(null)).toEqual(emptySpecMeta())
  })
})
