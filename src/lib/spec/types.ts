/**
 * Modelo de domínio do metadado de especificação (`spec_meta`).
 *
 * Estrutura normalizada extraída de um documento OpenAPI 3.x ou Swagger 2.0,
 * pronta para alimentar o detalhe do catálogo, o viewer e o sandbox do portal.
 * Todos os campos têm valor previsível mesmo quando a spec é parcial.
 */

/** Documento OpenAPI/Swagger bruto, tratado como mapa frouxo e não confiável. */
export type OpenApiDocument = Record<string, unknown>

export type ServerMeta = {
  url: string
  description: string
}

export type TagMeta = {
  name: string
  description: string
}

export type ApiProductRef = {
  name: string
  access: string
}

/** Nó de schema normalizado (recursivo, com `$ref` local resolvido). */
export type SchemaNode = {
  name: string
  type: string
  format: string
  description: string
  required: string[]
  enumValues: string[]
  ref: string
  itemsRef: string
  itemsType: string
  nullable: boolean
  deprecated: boolean
  readOnly: boolean
  writeOnly: boolean
  example: string | null
  items: SchemaNode | null
  oneOf: SchemaNode[]
  anyOf: SchemaNode[]
  allOf: SchemaNode[]
  properties: SchemaNode[]
}

export type ParameterMeta = {
  name: string
  in: string
  required: boolean
  description: string
  schema: SchemaNode | null
  example: string | null
}

export type RequestBodyMeta = {
  required: boolean
  description: string
  contentTypes: string[]
  schemaRef: string
  schema: SchemaNode | null
  example: string | null
}

export type ResponseMeta = {
  statusCode: string
  description: string
  contentTypes: string[]
  schemaRef: string
  schema: SchemaNode | null
  example: string | null
}

export type SecuritySchemeMeta = {
  name: string
  type: string
  scheme: string
  in: string
  headerName: string
  description: string
  bearerFormat: string
  openIdConnectUrl: string
  flows: Record<string, unknown>
  scopes: string[]
}

export type SecurityRequirement = {
  name: string
  scopes: string[]
}

export type OperationMeta = {
  method: string
  path: string
  operationId: string
  summary: string
  description: string
  deprecated: boolean
  tags: string[]
  parameters: ParameterMeta[]
  requestBody: RequestBodyMeta | null
  responses: ResponseMeta[]
  requestContentType: string | null
  responseContentType: string | null
  securitySchemes: SecuritySchemeMeta[]
  securityRequirements: SecurityRequirement[]
  requestExample: string | null
  responseExample: string | null
  extensions: Record<string, string | null>
}

/** Operação de webhook: mesmo metadado da operação, identificada por nome. */
export type WebhookMeta = Omit<
  OperationMeta,
  'requestContentType' | 'responseContentType'
> & {
  name: string
}

export type Governance = {
  deprecatedOperations: number
  securitySchemeCount: number
  webhookCount: number
  policies: string[]
  quotas: string[]
  slas: string[]
  extensions: Record<string, string | null>
}

export type RestQualityCheck = {
  id: string
  label: string
  status: 'pass' | 'warning' | 'error'
  severity: 'high' | 'medium' | 'low'
  message: string
}

export type RestQuality = {
  score: number
  status: 'good' | 'attention' | 'needs-work' | 'missing'
  passed: number
  total: number
  checks: RestQualityCheck[]
}

export type QualityGateCheck = {
  id: string
  label: string
  status: 'pass' | 'fail'
  required: boolean
  message: string
}

export type QualityGate = {
  status: 'pass' | 'fail'
  score: number
  passed: number
  total: number
  failedRequired: number
  requiredTotal: number
  checks: QualityGateCheck[]
}

/** Metadado completo de uma especificação. */
export type SpecMeta = {
  openapi: string
  version: string
  servers: ServerMeta[]
  operations: OperationMeta[]
  tags: TagMeta[]
  schemas: SchemaNode[]
  webhooks: WebhookMeta[]
  governance: Governance
  apigeeProducts: ApiProductRef[]
  canonicalSource: string
  restQuality: RestQuality
  qualityGate: QualityGate
}
