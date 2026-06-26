import { describe, expect, it } from 'vitest'
import {
  extractCanonicalSource,
  extractExtensions,
  extractGovernance,
  extractOperationMetadata,
  extractRequestBody,
  extractRequestExample,
  extractResponseExample,
  extractResponses,
  extractSchemas,
  extractSecurityRequirements,
  extractSecuritySchemes,
  extractServers,
  extractSpecApiProducts,
  extractTags,
  extractWebhookMetadata,
} from './extract'

describe('extractServers', () => {
  it('extrai servers OpenAPI 3', () => {
    expect(extractServers({ servers: [{ url: 'https://api.x', description: 'prod' }] })).toEqual([
      { url: 'https://api.x', description: 'prod' },
    ])
  })
  it('ignora servers sem url', () => {
    expect(extractServers({ servers: [{ description: 'sem url' }, 'lixo'] })).toEqual([])
  })
  it('infere server de Swagger 2.0 (host+basePath+schemes)', () => {
    expect(
      extractServers({ swagger: '2.0', host: 'api.x', basePath: '/v1', schemes: ['https', 'http'] }),
    ).toEqual([
      { url: 'https://api.x/v1', description: 'Inferido de Swagger 2.0' },
      { url: 'http://api.x/v1', description: 'Inferido de Swagger 2.0' },
    ])
  })
  it('Swagger 2.0 sem schemes assume https', () => {
    expect(extractServers({ swagger: '2.0', host: 'api.x' })).toEqual([
      { url: 'https://api.x', description: 'Inferido de Swagger 2.0' },
    ])
  })
  it('Swagger 2.0 ignora basePath "/"', () => {
    expect(extractServers({ swagger: '2.0', host: 'api.x', basePath: '/' })).toEqual([
      { url: 'https://api.x', description: 'Inferido de Swagger 2.0' },
    ])
  })
  it('Swagger 2.0 sem host retorna vazio', () => {
    expect(extractServers({ swagger: '2.0' })).toEqual([])
  })
  it('Swagger 2.0 com schemes só-"0" cai para https (filtro falsy)', () => {
    expect(extractServers({ swagger: '2.0', host: 'api.x', schemes: ['0'] })).toEqual([
      { url: 'https://api.x', description: 'Inferido de Swagger 2.0' },
    ])
  })
})

describe('extractTags', () => {
  it('extrai tags com nome', () => {
    expect(extractTags({ tags: [{ name: 'pets', description: '  bichos ' }, { description: 'sem nome' }] })).toEqual([
      { name: 'pets', description: 'bichos' },
    ])
  })
})

describe('extractSchemas', () => {
  it('extrai de components.schemas (OAS3)', () => {
    const schemas = extractSchemas({ components: { schemas: { Pet: { type: 'object' } } } })
    expect(schemas).toHaveLength(1)
    expect(schemas[0]?.name).toBe('Pet')
  })
  it('cai para definitions (Swagger 2.0)', () => {
    const schemas = extractSchemas({ definitions: { Pet: { type: 'object' } } })
    expect(schemas[0]?.name).toBe('Pet')
  })
})

describe('extractCanonicalSource', () => {
  it('lê extensão no topo', () => {
    expect(extractCanonicalSource({ 'x-openapi-source': ' http://x/spec ' })).toBe('http://x/spec')
  })
  it('cai para info', () => {
    expect(extractCanonicalSource({ info: { 'x-source-url': 'http://y' } })).toBe('http://y')
  })
  it('vazio quando ausente', () => {
    expect(extractCanonicalSource({})).toBe('')
  })
})

describe('extractSpecApiProducts', () => {
  it('extrai x-apigee-products', () => {
    expect(extractSpecApiProducts({ 'x-apigee-products': [{ name: 'p1', access: 'public' }, { access: 'sem nome' }] })).toEqual([
      { name: 'p1', access: 'public' },
    ])
  })
})

describe('extractExtensions', () => {
  it('captura só chaves x- e serializa não-escalares', () => {
    expect(extractExtensions({ 'x-num': 5, 'x-flag': true, 'x-obj': { a: 1 }, other: 'ignora' })).toEqual({
      'x-num': '5',
      'x-flag': '1',
      'x-obj': '{\n  "a": 1\n}',
    })
  })
})

describe('extractRequestExample / extractResponseExample', () => {
  it('exemplo direto no media (request)', () => {
    expect(extractRequestExample({ requestBody: { content: { 'application/json': { example: { a: 1 } } } } })).toBe(
      '{\n  "a": 1\n}',
    )
  })
  it('exemplo via examples.<nome>.value (request)', () => {
    expect(
      extractRequestExample({ requestBody: { content: { 'application/json': { examples: { ok: { value: 'hi' } } } } } }),
    ).toBe('hi')
  })
  it('exemplo via schema.example (response)', () => {
    expect(
      extractResponseExample({ responses: { '200': { content: { 'application/json': { schema: { example: 'r' } } } } } }),
    ).toBe('r')
  })
  it('null quando sem exemplos', () => {
    expect(extractRequestExample({})).toBeNull()
    expect(extractResponseExample({})).toBeNull()
  })
})

describe('extractRequestBody', () => {
  it('OpenAPI 3 requestBody', () => {
    const body = extractRequestBody(
      {
        requestBody: {
          required: true,
          description: 'corpo',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
        },
      },
      { components: { schemas: { Pet: { type: 'object' } } } },
    )
    expect(body?.required).toBe(true)
    expect(body?.contentTypes).toEqual(['application/json'])
    expect(body?.schemaRef).toBe('#/components/schemas/Pet')
    expect(body?.schema?.type).toBe('object')
  })
  it('Swagger 2.0 body param', () => {
    const body = extractRequestBody(
      {
        parameters: [{ name: 'b', in: 'body', required: true, schema: { type: 'object' } }],
        consumes: ['application/xml'],
      },
      {},
    )
    expect(body?.required).toBe(true)
    expect(body?.contentTypes).toEqual(['application/xml'])
    expect(body?.schema?.type).toBe('object')
  })
  it('null sem requestBody nem body param', () => {
    expect(extractRequestBody({}, {})).toBeNull()
  })
})

describe('extractResponses', () => {
  it('extrai responses com schema e exemplo', () => {
    const responses = extractResponses(
      {
        responses: {
          '200': {
            description: 'ok',
            content: { 'application/json': { schema: { type: 'object' }, example: { x: 1 } } },
          },
        },
      },
      {},
    )
    expect(responses).toHaveLength(1)
    expect(responses[0]?.statusCode).toBe('200')
    expect(responses[0]?.contentTypes).toEqual(['application/json'])
    expect(responses[0]?.example).toBe('{\n  "x": 1\n}')
  })
  it('Swagger 2.0 response.schema.$ref', () => {
    const responses = extractResponses(
      { responses: { '200': { description: 'ok', schema: { $ref: '#/definitions/Pet' } } } },
      { definitions: { Pet: { type: 'object' } } },
    )
    expect(responses[0]?.schemaRef).toBe('#/definitions/Pet')
  })
})

describe('extractSecuritySchemes / Requirements', () => {
  const spec = {
    security: [{ apiKey: [] }],
    components: { securitySchemes: { apiKey: { type: 'apiKey', in: 'header', name: 'X-Key' } } },
  }
  it('resolve esquema por requisito da operação', () => {
    const schemes = extractSecuritySchemes(spec, {})
    expect(schemes).toHaveLength(1)
    expect(schemes[0]?.name).toBe('apiKey')
    expect(schemes[0]?.type).toBe('apiKey')
    expect(schemes[0]?.headerName).toBe('X-Key')
  })
  it('normaliza fluxos OAuth Swagger 2.0 e preserva o mapa de scopes', () => {
    const s2 = {
      security: [{ oauth: ['read'] }],
      securityDefinitions: {
        oauth: {
          type: 'oauth2',
          flow: 'accessCode',
          authorizationUrl: 'http://a',
          tokenUrl: 'http://t',
          scopes: { read: 'Ler', write: 'Escrever' },
        },
      },
    }
    const schemes = extractSecuritySchemes(s2, {})
    const flows = schemes[0]?.flows as Record<string, { scopes: Record<string, string> }>
    expect(flows).toHaveProperty('authorizationCode')
    expect(flows.authorizationCode?.scopes).toEqual({ read: 'Ler', write: 'Escrever' })
  })
  it('lista requisitos crus', () => {
    expect(extractSecurityRequirements(spec, {})).toEqual([{ name: 'apiKey', scopes: [] }])
  })
  it('operação sobrepõe security do documento', () => {
    expect(extractSecurityRequirements(spec, { security: [{ oauth: ['w'] }] })).toEqual([
      { name: 'oauth', scopes: ['w'] },
    ])
  })
})

describe('extractOperationMetadata', () => {
  const spec = {
    paths: {
      '/pets/{id}': {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        get: { operationId: 'getPet', summary: 'Get', tags: ['pets'], responses: { '200': { description: 'ok' } } },
        post: { operationId: 'addPet', deprecated: true, responses: { '201': { description: 'criado' } } },
        options: { summary: 'ignora' },
      },
    },
  }
  it('extrai operações HTTP e mescla parâmetros do path', () => {
    const ops = extractOperationMetadata(spec)
    expect(ops.map((o) => o.method)).toEqual(['GET', 'POST'])
    expect(ops[0]?.path).toBe('/pets/{id}')
    expect(ops[0]?.parameters).toHaveLength(1)
    expect(ops[0]?.parameters[0]?.name).toBe('id')
    expect(ops[0]?.tags).toEqual(['pets'])
    expect(ops[1]?.deprecated).toBe(true)
  })
})

describe('extractWebhookMetadata', () => {
  it('extrai webhooks identificados por nome', () => {
    const hooks = extractWebhookMetadata({
      webhooks: { newPet: { post: { operationId: 'onNewPet', responses: { '200': { description: 'ok' } } } } },
    })
    expect(hooks).toHaveLength(1)
    expect(hooks[0]?.name).toBe('newPet')
    expect(hooks[0]?.method).toBe('POST')
    expect(hooks[0]?.path).toBe('newPet')
  })
})

describe('extractGovernance', () => {
  it('agrega deprecated/security/webhooks/extensões', () => {
    const spec = {
      'x-apigee-policies': ['quota', ''],
      components: { securitySchemes: { a: {}, b: {} } },
      'x-team': 'plataforma',
    }
    const operations = extractOperationMetadata({
      paths: { '/x': { get: { deprecated: true, responses: {} }, post: { responses: {} } } },
    })
    const webhooks = extractWebhookMetadata({ webhooks: { h: { post: { responses: {} } } } })
    const gov = extractGovernance(spec, operations, webhooks)
    expect(gov.deprecatedOperations).toBe(1)
    expect(gov.securitySchemeCount).toBe(2)
    expect(gov.webhookCount).toBe(1)
    expect(gov.policies).toEqual(['quota'])
    // extensions captura toda chave x- do topo (inclusive as de governança).
    expect(gov.extensions['x-team']).toBe('plataforma')
    expect(gov.extensions).toHaveProperty('x-apigee-policies')
  })
})
