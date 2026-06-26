import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiSpecViewer } from './ApiSpecViewer'
import type {
  OperationMeta,
  ParameterMeta,
  SchemaNode,
  WebhookMeta,
} from '@/lib/spec/types'

function makeOp(overrides: Partial<OperationMeta> = {}): OperationMeta {
  return {
    method: 'GET',
    path: '/pets',
    operationId: 'listPets',
    summary: 'Lista pets',
    description: '',
    deprecated: false,
    tags: [],
    parameters: [],
    requestBody: null,
    responses: [],
    requestContentType: null,
    responseContentType: null,
    securitySchemes: [],
    securityRequirements: [],
    requestExample: null,
    responseExample: null,
    extensions: {},
    ...overrides,
  }
}

function param(overrides: Partial<ParameterMeta> = {}): ParameterMeta {
  return {
    name: 'id',
    in: 'path',
    required: true,
    description: 'Identificador',
    schema: null,
    example: null,
    ...overrides,
  }
}

function schema(overrides: Partial<SchemaNode> = {}): SchemaNode {
  return {
    name: '',
    type: 'object',
    format: '',
    description: '',
    required: [],
    enumValues: [],
    ref: '',
    itemsRef: '',
    itemsType: '',
    nullable: false,
    deprecated: false,
    readOnly: false,
    writeOnly: false,
    example: null,
    items: null,
    oneOf: [],
    anyOf: [],
    allOf: [],
    properties: [],
    ...overrides,
  }
}

function webhook(overrides: Partial<WebhookMeta> = {}): WebhookMeta {
  return {
    name: 'petCreated',
    method: 'POST',
    path: '',
    operationId: '',
    summary: '',
    description: '',
    deprecated: false,
    tags: [],
    parameters: [],
    requestBody: null,
    responses: [],
    securitySchemes: [],
    securityRequirements: [],
    requestExample: null,
    responseExample: null,
    extensions: {},
    ...overrides,
  }
}

describe('ApiSpecViewer', () => {
  it('sem operações, servidores, modelos nem webhooks → mensagem de spec ausente', () => {
    render(<ApiSpecViewer operations={[]} servers={[]} />)
    expect(screen.getByText(/ainda não tem uma especificação openapi/i)).toBeInTheDocument()
  })

  it('é resiliente a operations/servers undefined', () => {
    render(<ApiSpecViewer />)
    expect(screen.getByText(/ainda não tem uma especificação openapi/i)).toBeInTheDocument()
  })

  it('renderiza os servidores', () => {
    render(
      <ApiSpecViewer
        operations={[]}
        servers={[{ url: 'https://api.example/v1', description: 'Produção' }]}
      />,
    )
    expect(screen.getByText('https://api.example/v1')).toBeInTheDocument()
    expect(screen.getByText(/produção/i)).toBeInTheDocument()
  })

  it('renderiza método, path, summary, parâmetros e respostas da operação', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[
          makeOp({
            method: 'POST',
            path: '/pets/{id}',
            summary: 'Cria pet',
            parameters: [param({ name: 'id' })],
            responses: [
              { statusCode: '201', description: 'Criado', contentTypes: ['application/json'], schemaRef: '', schema: null, example: null },
            ],
          }),
        ]}
      />,
    )
    expect(screen.getByText('POST')).toBeInTheDocument()
    expect(screen.getByText('/pets/{id}')).toBeInTheDocument()
    expect(screen.getByText('Cria pet')).toBeInTheDocument()
    expect(screen.getByText('id')).toBeInTheDocument()
    expect(screen.getByText('201')).toBeInTheDocument()
    expect(screen.getByText(/criado/i)).toBeInTheDocument()
    expect(screen.getByText(/operações \(1\)/i)).toBeInTheDocument()
  })

  it('marca operação deprecated', () => {
    render(<ApiSpecViewer servers={[]} operations={[makeOp({ deprecated: true })]} />)
    expect(screen.getByText(/deprecated/i)).toBeInTheDocument()
  })

  // --- F2.1: viewer completo ---

  it('mostra o tipo do parâmetro a partir do schema', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[
          makeOp({
            parameters: [
              param({ name: 'limit', in: 'query', schema: schema({ type: 'integer', format: 'int32' }) }),
            ],
          }),
        ]}
      />,
    )
    expect(screen.getByText('integer (int32)')).toBeInTheDocument()
  })

  it('renderiza as propriedades do corpo da requisição com obrigatoriedade', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[
          makeOp({
            method: 'POST',
            requestBody: {
              required: true,
              description: 'Pet a criar',
              contentTypes: ['application/json'],
              schemaRef: '#/components/schemas/Pet',
              schema: schema({
                properties: [schema({ name: 'name', type: 'string' }), schema({ name: 'tag', type: 'string' })],
                required: ['name'],
              }),
              example: null,
            },
          }),
        ]}
      />,
    )
    expect(screen.getByText('name')).toBeInTheDocument()
    expect(screen.getByText('tag')).toBeInTheDocument()
    const nameRow = screen.getByText('name').closest('tr')
    expect(nameRow).not.toBeNull()
    expect(within(nameRow as HTMLElement).getByText('sim')).toBeInTheDocument()
    const tagRow = screen.getByText('tag').closest('tr')
    expect(within(tagRow as HTMLElement).getByText('não')).toBeInTheDocument()
  })

  it('resolve o nome do $ref no schema da resposta', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[
          makeOp({
            responses: [
              {
                statusCode: '200',
                description: 'OK',
                contentTypes: ['application/json'],
                schemaRef: '#/components/schemas/Pet',
                schema: schema({ ref: '#/components/schemas/Pet', type: '' }),
                example: null,
              },
            ],
          }),
        ]}
      />,
    )
    expect(screen.getByText('Pet')).toBeInTheDocument()
  })

  it('renderiza exemplo de requisição e de resposta', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[
          makeOp({
            method: 'POST',
            requestBody: {
              required: true,
              description: '',
              contentTypes: ['application/json'],
              schemaRef: '',
              schema: null,
              example: null,
            },
            requestExample: '{"name":"Rex"}',
            responses: [
              {
                statusCode: '200',
                description: 'OK',
                contentTypes: ['application/json'],
                schemaRef: '',
                schema: null,
                example: '{"id":1}',
              },
            ],
          }),
        ]}
      />,
    )
    expect(screen.getByText('{"name":"Rex"}')).toBeInTheDocument()
    expect(screen.getByText('{"id":1}')).toBeInTheDocument()
  })

  it('agrupa operações por tag e oferece navegação', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        tags={[
          { name: 'pets', description: 'Operações de pets' },
          { name: 'store', description: '' },
        ]}
        operations={[
          makeOp({ operationId: 'listPets', path: '/pets', tags: ['pets'] }),
          makeOp({ method: 'POST', operationId: 'createOrder', path: '/orders', tags: ['store'] }),
        ]}
      />,
    )
    expect(screen.getByRole('navigation', { name: /operações por tag/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'pets (1)' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'store (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'pets' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'store' })).toBeInTheDocument()
    expect(screen.getByText('Operações de pets')).toBeInTheDocument()
    expect(screen.queryByText(/operações \(2\)/i)).not.toBeInTheDocument()
  })

  it('mantém lista plana quando nenhuma operação tem tag', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[makeOp({ tags: [] }), makeOp({ method: 'POST', path: '/x', tags: [] })]}
      />,
    )
    expect(screen.getByText(/operações \(2\)/i)).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: /operações por tag/i })).not.toBeInTheDocument()
  })

  it('renderiza a galeria de modelos (schemas)', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[]}
        schemas={[schema({ name: 'Pet', properties: [schema({ name: 'id', type: 'integer' })] })]}
      />,
    )
    expect(screen.getByText('Modelos (1)')).toBeInTheDocument()
    expect(screen.getByText('Pet')).toBeInTheDocument()
    expect(screen.getByText('id')).toBeInTheDocument()
  })

  it('renderiza os valores de enum', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[
          makeOp({
            parameters: [
              param({ name: 'status', in: 'query', schema: schema({ type: 'string', enumValues: ['active', 'blocked'] }) }),
            ],
          }),
        ]}
      />,
    )
    expect(screen.getByText(/valores: active, blocked/i)).toBeInTheDocument()
  })

  it('renderiza webhooks', () => {
    render(
      <ApiSpecViewer
        servers={[]}
        operations={[]}
        webhooks={[webhook({ name: 'petCreated', summary: 'Pet criado' })]}
      />,
    )
    expect(screen.getByText('Webhooks (1)')).toBeInTheDocument()
    expect(screen.getByText('petCreated')).toBeInTheDocument()
  })

  it('não quebra com schema profundamente aninhado (guarda de profundidade)', () => {
    let node = schema({ name: 'leaf', type: 'string' })
    for (let i = 0; i < 12; i++) {
      node = schema({ name: `level${i}`, properties: [node] })
    }
    render(<ApiSpecViewer servers={[]} operations={[]} schemas={[schema({ name: 'Deep', properties: [node] })]} />)
    expect(screen.getByText('Deep')).toBeInTheDocument()
  })
})
