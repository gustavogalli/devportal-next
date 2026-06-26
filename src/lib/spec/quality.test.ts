import { describe, expect, it } from 'vitest'
import { extractOperationMetadata, extractServers } from './extract'
import { buildQualityGate, emptyRestQuality, evaluateRestQuality } from './quality'
import type { OpenApiDocument } from './types'

const goodSpec: OpenApiDocument = {
  openapi: '3.0.0',
  info: { title: 'Pets', version: '1.0.0' },
  servers: [{ url: 'https://api.x' }],
  security: [{ apiKey: [] }],
  components: {
    schemas: { Pet: { type: 'object' } },
    securitySchemes: { apiKey: { type: 'apiKey', in: 'header', name: 'X-Key' } },
  },
  paths: {
    '/pets/{id}': {
      get: {
        operationId: 'getPet',
        summary: 'Busca pet',
        tags: ['pets'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'ok', content: { 'application/json': { schema: { type: 'object' }, example: { a: 1 } } } },
          '404': { description: 'nao achou' },
        },
      },
    },
  },
}

describe('evaluateRestQuality', () => {
  it('spec completa pontua alto', () => {
    const result = evaluateRestQuality(goodSpec, extractOperationMetadata(goodSpec), extractServers(goodSpec))
    expect(result.total).toBe(14)
    expect(result.score).toBeGreaterThanOrEqual(90)
    expect(result.status).toBe('good')
    expect(result.checks.find((c) => c.id === 'servers_https')?.status).toBe('pass')
    expect(result.checks.find((c) => c.id === 'path_parameters')?.status).toBe('pass')
  })

  it('spec esparsa pontua baixo e marca warnings', () => {
    const sparse: OpenApiDocument = { openapi: '3.0.0', paths: { '/x': { get: {} } } }
    const result = evaluateRestQuality(sparse, extractOperationMetadata(sparse), extractServers(sparse))
    expect(result.status).toBe('needs-work')
    expect(result.checks.find((c) => c.id === 'info_title')?.status).toBe('warning')
    expect(result.checks.find((c) => c.id === 'servers')?.status).toBe('warning')
  })

  it('servers http reprova servers_https', () => {
    const spec: OpenApiDocument = { ...goodSpec, servers: [{ url: 'http://api.x' }] }
    const result = evaluateRestQuality(spec, extractOperationMetadata(spec), extractServers(spec))
    expect(result.checks.find((c) => c.id === 'servers_https')?.status).toBe('warning')
  })

  it('path param não declarado reprova path_parameters', () => {
    const spec: OpenApiDocument = { openapi: '3.0.0', paths: { '/pets/{id}': { get: { responses: { '200': { description: 'ok' } } } } } }
    const result = evaluateRestQuality(spec, extractOperationMetadata(spec), extractServers(spec))
    expect(result.checks.find((c) => c.id === 'path_parameters')?.status).toBe('warning')
  })
})

describe('buildQualityGate', () => {
  it('spec completa passa o gate', () => {
    const gate = buildQualityGate(goodSpec)
    expect(gate.total).toBe(9)
    expect(gate.status).toBe('pass')
    expect(gate.failedRequired).toBe(0)
    expect(gate.requiredTotal).toBe(6)
  })

  it('null reprova todos os obrigatórios', () => {
    const gate = buildQualityGate(null)
    expect(gate.status).toBe('fail')
    expect(gate.failedRequired).toBe(6)
    expect(gate.checks.every((c) => c.status === 'fail')).toBe(true)
  })

  it('opcional reprovado não derruba o gate', () => {
    const noProducts: OpenApiDocument = { ...goodSpec }
    const gate = buildQualityGate(noProducts)
    expect(gate.checks.find((c) => c.id === 'api_products')?.status).toBe('fail')
    expect(gate.checks.find((c) => c.id === 'api_products')?.required).toBe(false)
    expect(gate.status).toBe('pass')
  })

  it('mensagem do api_products não cita frameworks legados', () => {
    const gate = buildQualityGate(goodSpec)
    const msg = gate.checks.find((c) => c.id === 'api_products')?.message ?? ''
    expect(msg).not.toMatch(/drupal/i)
  })

  it('falta de schemas reprova obrigatório e falha o gate', () => {
    const spec: OpenApiDocument = {
      openapi: '3.0.0',
      servers: [{ url: 'https://api.x' }],
      security: [{ k: [] }],
      paths: { '/x': { get: { responses: { '200': { description: 'ok' } } } } },
    }
    const gate = buildQualityGate(spec)
    expect(gate.checks.find((c) => c.id === 'schemas')?.status).toBe('fail')
    expect(gate.status).toBe('fail')
  })
})

describe('emptyRestQuality', () => {
  it('monta o placeholder de "sem spec"', () => {
    const q = emptyRestQuality('Sem OpenAPI/Swagger anexado.')
    expect(q.status).toBe('missing')
    expect(q.checks).toHaveLength(1)
    expect(q.checks[0]?.status).toBe('error')
  })
})
