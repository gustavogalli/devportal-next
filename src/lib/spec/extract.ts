import 'server-only'
import { bool, str, strList, strListCompact, toList, toRecord, trimmed } from './coerce'
import {
  HTTP_METHODS,
  mergeParameters,
  normalizeParameters,
  normalizeSchema,
  rawOperations,
  stringifyExample,
} from './parse'
import type {
  ApiProductRef,
  Governance,
  OpenApiDocument,
  OperationMeta,
  RequestBodyMeta,
  ResponseMeta,
  SchemaNode,
  SecurityRequirement,
  SecuritySchemeMeta,
  ServerMeta,
  TagMeta,
  WebhookMeta,
} from './types'

const SCHEME_ALIASES = ['x-canonical-openapi-url', 'x-openapi-source', 'x-source-url', 'x-apigee-spec-url'] as const

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmpty(record: Record<string, unknown> | null): boolean {
  return record !== null && Object.keys(record).length > 0
}

/** Definições de schema do documento (`components.schemas` ou `definitions`). */
function schemaDefinitions(spec: OpenApiDocument): Record<string, unknown> {
  const components = toRecord(toRecord(spec.components).schemas)
  return nonEmpty(components) ? components : toRecord(spec.definitions)
}

/** Definições de security scheme (`components.securitySchemes` ou `securityDefinitions`). */
function securityDefinitions(spec: OpenApiDocument): Record<string, unknown> {
  const components = toRecord(toRecord(spec.components).securitySchemes)
  return nonEmpty(components) ? components : toRecord(spec.securityDefinitions)
}

/** Servers declarados, com inferência a partir de `host`/`basePath`/`schemes` (Swagger 2.0). */
export function extractServers(spec: OpenApiDocument): ServerMeta[] {
  const servers: ServerMeta[] = []
  for (const server of toList(spec.servers)) {
    if (isObject(server) && bool(server.url)) {
      servers.push({ url: str(server.url), description: str(server.description) })
    }
  }

  if (servers.length > 0 || !bool(spec.swagger)) return servers

  const host = trimmed(spec.host)
  if (host === '') return []
  const basePath = trimmed(spec.basePath)
  let schemes = strListCompact(spec.schemes ?? ['https'])
  if (schemes.length === 0) schemes = ['https']

  for (const rawScheme of schemes) {
    const scheme = rawScheme.toLowerCase()
    if (scheme !== 'http' && scheme !== 'https') continue
    servers.push({
      url: `${scheme}://${host}${basePath !== '/' ? basePath : ''}`,
      description: 'Inferido de Swagger 2.0',
    })
  }

  return servers
}

export function extractTags(spec: OpenApiDocument): TagMeta[] {
  const items: TagMeta[] = []
  for (const tag of toList(spec.tags)) {
    if (isObject(tag) && bool(tag.name)) {
      items.push({ name: str(tag.name), description: trimmed(tag.description) })
    }
  }
  return items
}

export function extractSchemas(spec: OpenApiDocument): SchemaNode[] {
  const items: SchemaNode[] = []
  for (const [name, schema] of Object.entries(schemaDefinitions(spec))) {
    if (isObject(schema)) items.push(normalizeSchema(name, schema, spec))
  }
  return items
}

/** URL canônica da OpenAPI declarada via extensão (no topo ou em `info`). */
export function extractCanonicalSource(spec: OpenApiDocument): string {
  for (const key of SCHEME_ALIASES) {
    const value = trimmed(spec[key])
    if (value !== '') return value
  }
  const info = toRecord(spec.info)
  for (const key of SCHEME_ALIASES) {
    const value = trimmed(info[key])
    if (value !== '') return value
  }
  return ''
}

export function extractSpecApiProducts(spec: OpenApiDocument): ApiProductRef[] {
  const items: ApiProductRef[] = []
  for (const product of toList(spec['x-apigee-products'])) {
    if (isObject(product) && bool(product.name)) {
      items.push({ name: str(product.name), access: str(product.access) })
    }
  }
  return items
}

/** Extensões `x-*` de um objeto, com escalares como string e o resto como JSON. */
export function extractExtensions(value: Record<string, unknown>): Record<string, string | null> {
  const items: Record<string, string | null> = {}
  for (const [key, item] of Object.entries(value)) {
    if (key.startsWith('x-')) {
      const scalar = typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean'
      items[key] = scalar ? str(item) : stringifyExample(item)
    }
  }
  return items
}

function extractFirstSchemaRef(content: Record<string, unknown>): string {
  for (const media of Object.values(content)) {
    if (!isObject(media)) continue
    const schema = toRecord(media.schema)
    if (bool(schema.$ref)) return str(schema.$ref)
    const itemsRef = toRecord(schema.items).$ref
    if (bool(itemsRef)) return str(itemsRef)
  }
  return ''
}

function extractFirstSchema(content: Record<string, unknown>): Record<string, unknown> | null {
  for (const media of Object.values(content)) {
    if (isObject(media) && isObject(media.schema)) return media.schema
  }
  return null
}

function extractFirstContentType(content: Record<string, unknown>): string | null {
  for (const [contentType, definition] of Object.entries(content)) {
    if (definition !== null && typeof definition === 'object') return str(contentType)
  }
  return null
}

function extractResponseContentType(responses: Record<string, unknown>): string | null {
  for (const response of Object.values(responses)) {
    if (!isObject(response)) continue
    const contentType = extractFirstContentType(toRecord(response.content))
    if (contentType) return contentType
  }
  return null
}

/** Primeiro exemplo declarado em um media type (example direto, examples ou schema.example). */
function mediaExample(media: Record<string, unknown>): { found: boolean; value: string | null } {
  if (Object.prototype.hasOwnProperty.call(media, 'example')) {
    return { found: true, value: stringifyExample(media.example) }
  }
  const examples = media.examples
  if (isObject(examples) && Object.keys(examples).length > 0) {
    const first = Object.values(examples)[0]
    if (isObject(first) && Object.prototype.hasOwnProperty.call(first, 'value')) {
      return { found: true, value: stringifyExample(first.value) }
    }
  }
  const schema = media.schema
  if (isObject(schema) && schema.example !== undefined && schema.example !== null) {
    return { found: true, value: stringifyExample(schema.example) }
  }
  return { found: false, value: null }
}

export function extractRequestExample(operation: Record<string, unknown>): string | null {
  const content = toRecord(operation.requestBody).content
  if (!isObject(content)) return null
  for (const media of Object.values(content)) {
    if (!isObject(media)) continue
    const result = mediaExample(media)
    if (result.found) return result.value
  }
  return null
}

export function extractResponseExample(operation: Record<string, unknown>): string | null {
  const responses = operation.responses
  if (!isObject(responses)) return null
  for (const response of Object.values(responses)) {
    if (!isObject(response)) continue
    const content = response.content
    if (!isObject(content)) continue
    for (const media of Object.values(content)) {
      if (!isObject(media)) continue
      const result = mediaExample(media)
      if (result.found) return result.value
    }
  }
  return null
}

export function extractRequestBody(
  operation: Record<string, unknown>,
  spec: OpenApiDocument,
): RequestBodyMeta | null {
  const requestBody = operation.requestBody
  if (isObject(requestBody)) {
    const content = toRecord(requestBody.content)
    const schema = extractFirstSchema(content)
    return {
      required: bool(requestBody.required),
      description: trimmed(requestBody.description),
      contentTypes: Object.keys(content),
      schemaRef: extractFirstSchemaRef(content),
      schema: nonEmpty(schema) ? normalizeSchema('requestBody', schema as Record<string, unknown>, spec) : null,
      example: extractRequestExample(operation),
    }
  }

  for (const parameter of toList(operation.parameters)) {
    if (!isObject(parameter) || str(parameter.in) !== 'body') continue
    const schema = isObject(parameter.schema) ? parameter.schema : {}
    const consumes = operation.consumes ?? spec.consumes ?? ['application/json']
    return {
      required: bool(parameter.required),
      description: trimmed(parameter.description),
      contentTypes: strList(consumes),
      schemaRef: str(toRecord(parameter.schema).$ref),
      schema: nonEmpty(schema) ? normalizeSchema('requestBody', schema, spec) : null,
      example: stringifyExample(parameter.example ?? toRecord(parameter.schema).example ?? null),
    }
  }

  return null
}

export function extractResponses(
  operation: Record<string, unknown>,
  spec: OpenApiDocument,
): ResponseMeta[] {
  const items: ResponseMeta[] = []
  for (const [status, response] of Object.entries(toRecord(operation.responses))) {
    if (!isObject(response)) continue
    const content = toRecord(response.content)
    let schema = extractFirstSchema(content)
    let schemaRef = extractFirstSchemaRef(content)
    if (schemaRef === '' && bool(toRecord(response.schema).$ref)) {
      schemaRef = str(toRecord(response.schema).$ref)
      if (isObject(response.schema)) schema = response.schema
    }
    items.push({
      statusCode: str(status),
      description: trimmed(response.description),
      contentTypes: Object.keys(content),
      schemaRef,
      schema: nonEmpty(schema) ? normalizeSchema(`response${status}`, schema as Record<string, unknown>, spec) : null,
      example: extractResponseExample({ responses: { [status]: response } }),
    })
  }
  return items
}

function normalizeOAuthFlows(definition: Record<string, unknown>): Record<string, unknown> {
  if (isObject(definition.flows)) return definition.flows
  const flow = str(definition.flow)
  if (flow === '') return {}
  const flowName = flow === 'accessCode'
    ? 'authorizationCode'
    : flow === 'application'
      ? 'clientCredentials'
      : flow
  return {
    [flowName]: {
      authorizationUrl: str(definition.authorizationUrl),
      tokenUrl: str(definition.tokenUrl),
      refreshUrl: str(definition.refreshUrl),
      // scopes em Swagger 2.0 é um mapa { nome: descrição } — preservar as chaves.
      scopes: toRecord(definition.scopes),
    },
  }
}

export function extractSecuritySchemes(
  spec: OpenApiDocument,
  operation: Record<string, unknown>,
): SecuritySchemeMeta[] {
  const requirements = operation.security ?? spec.security ?? []
  if (requirements === null || typeof requirements !== 'object') return []
  const definitions = securityDefinitions(spec)
  const items: SecuritySchemeMeta[] = []
  for (const requirement of toList(requirements)) {
    if (!isObject(requirement)) continue
    for (const [name, scopes] of Object.entries(requirement)) {
      const definition = toRecord(definitions[name])
      items.push({
        name: str(name),
        type: str(definition.type),
        scheme: str(definition.scheme),
        in: str(definition.in),
        headerName: str(definition.name),
        description: trimmed(definition.description),
        bearerFormat: str(definition.bearerFormat),
        openIdConnectUrl: str(definition.openIdConnectUrl),
        flows: normalizeOAuthFlows(definition),
        scopes: strList(scopes),
      })
    }
  }
  return items
}

export function extractSecurityRequirements(
  spec: OpenApiDocument,
  operation: Record<string, unknown>,
): SecurityRequirement[] {
  const requirements = operation.security ?? spec.security ?? []
  const items: SecurityRequirement[] = []
  for (const requirement of toList(requirements)) {
    if (!isObject(requirement)) continue
    for (const [name, scopes] of Object.entries(requirement)) {
      items.push({ name: str(name), scopes: strList(scopes) })
    }
  }
  return items
}

export function extractOperationMetadata(spec: OpenApiDocument): OperationMeta[] {
  const operations: OperationMeta[] = []
  for (const [pathName, methods] of Object.entries(toRecord(spec.paths))) {
    if (!isObject(methods)) continue
    const shared = normalizeParameters(methods.parameters)
    for (const [method, operation] of Object.entries(methods)) {
      if (!isObject(operation)) continue
      const normalizedMethod = method.toUpperCase()
      if (!(HTTP_METHODS as readonly string[]).includes(normalizedMethod)) continue
      operations.push({
        method: normalizedMethod,
        path: str(pathName),
        operationId: str(operation.operationId),
        summary: str(operation.summary),
        description: trimmed(operation.description),
        deprecated: bool(operation.deprecated),
        tags: strList(operation.tags),
        parameters: mergeParameters(shared, normalizeParameters(operation.parameters)),
        requestBody: extractRequestBody(operation, spec),
        responses: extractResponses(operation, spec),
        requestContentType: extractFirstContentType(toRecord(toRecord(operation.requestBody).content)),
        responseContentType: extractResponseContentType(toRecord(operation.responses)),
        securitySchemes: extractSecuritySchemes(spec, operation),
        securityRequirements: extractSecurityRequirements(spec, operation),
        requestExample: extractRequestExample(operation),
        responseExample: extractResponseExample(operation),
        extensions: extractExtensions(operation),
      })
    }
  }
  return operations
}

export function extractWebhookMetadata(spec: OpenApiDocument): WebhookMeta[] {
  const items: WebhookMeta[] = []
  for (const [webhookName, pathItem] of Object.entries(toRecord(spec.webhooks))) {
    if (!isObject(pathItem)) continue
    const shared = normalizeParameters(pathItem.parameters)
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!isObject(operation)) continue
      const normalizedMethod = method.toUpperCase()
      if (!(HTTP_METHODS as readonly string[]).includes(normalizedMethod)) continue
      items.push({
        name: str(webhookName),
        method: normalizedMethod,
        path: str(webhookName),
        operationId: str(operation.operationId),
        summary: str(operation.summary),
        description: trimmed(operation.description),
        deprecated: bool(operation.deprecated),
        tags: strList(operation.tags),
        parameters: mergeParameters(shared, normalizeParameters(operation.parameters)),
        requestBody: extractRequestBody(operation, spec),
        responses: extractResponses(operation, spec),
        securitySchemes: extractSecuritySchemes(spec, operation),
        securityRequirements: extractSecurityRequirements(spec, operation),
        requestExample: extractRequestExample(operation),
        responseExample: extractResponseExample(operation),
        extensions: extractExtensions(operation),
      })
    }
  }
  return items
}

export function extractGovernance(
  spec: OpenApiDocument,
  operations: OperationMeta[],
  webhooks: WebhookMeta[],
): Governance {
  return {
    deprecatedOperations: operations.filter((operation) => operation.deprecated).length,
    securitySchemeCount: Object.keys(securityDefinitions(spec)).length,
    webhookCount: webhooks.length,
    policies: strListCompact(spec['x-apigee-policies'] ?? spec['x-policies'] ?? []),
    quotas: strListCompact(spec['x-apigee-quotas'] ?? spec['x-quotas'] ?? []),
    slas: strListCompact(spec['x-slas'] ?? spec['x-sla'] ?? []),
    extensions: extractExtensions(spec),
  }
}

export { rawOperations }
