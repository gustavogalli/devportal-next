import 'server-only'
import { bool, toList, toRecord, trimmed } from './coerce'
import {
  extractOperationMetadata,
  extractRequestExample,
  extractResponseExample,
  extractServers,
  extractSpecApiProducts,
} from './extract'
import {
  mergeParameters,
  normalizeParameters,
  rawOperations,
  rawOperationsForPath,
} from './parse'
import type {
  OpenApiDocument,
  OperationMeta,
  QualityGate,
  QualityGateCheck,
  RestQuality,
  RestQualityCheck,
  ServerMeta,
} from './types'

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmptyRecord(value: unknown): boolean {
  return isObject(value) && Object.keys(value).length > 0
}

/** Classe HTTP de um código de resposta ('200' → 2, '2XX'/'default' → 0). */
function statusClass(code: string): number {
  const parsed = Number.parseInt(code, 10)
  return Math.floor((Number.isNaN(parsed) ? 0 : parsed) / 100)
}

function operationResponses(operation: Record<string, unknown>): Record<string, unknown> {
  return isObject(operation.responses) ? operation.responses : {}
}

// ---- Predicados sobre operações normalizadas ----

function allOperationsHaveSummary(operations: OperationMeta[]): boolean {
  return operations.length > 0 && operations.every((operation) => operation.summary.trim() !== '')
}

function allOperationsHaveTags(operations: OperationMeta[]): boolean {
  return operations.length > 0 && operations.every((operation) => operation.tags.length > 0)
}

// ---- Predicados sobre operações cruas ----

function allRawOperationsHave(spec: OpenApiDocument, field: string): boolean {
  const operations = rawOperations(spec)
  return operations.length > 0 && operations.every((operation) => trimmed(operation[field]) !== '')
}

function anyRawOperationHas(spec: OpenApiDocument, field: string): boolean {
  return rawOperations(spec).some((operation) => Object.prototype.hasOwnProperty.call(operation, field))
}

function allRawOperationsHaveResponses(spec: OpenApiDocument): boolean {
  const operations = rawOperations(spec)
  return operations.length > 0 && operations.every((operation) => nonEmptyRecord(operation.responses))
}

function allRawOperationsHaveStatusClass(spec: OpenApiDocument, klass: number): boolean {
  const operations = rawOperations(spec)
  if (operations.length === 0) return false
  return operations.every((operation) =>
    Object.keys(operationResponses(operation)).some((code) => statusClass(code) === klass),
  )
}

function allRawOperationsHaveErrorResponse(spec: OpenApiDocument): boolean {
  const operations = rawOperations(spec)
  if (operations.length === 0) return false
  return operations.every((operation) => {
    const responses = operationResponses(operation)
    if (Object.prototype.hasOwnProperty.call(responses, 'default')) return true
    return Object.keys(responses).some((code) => statusClass(code) === 4 || statusClass(code) === 5)
  })
}

function pathParameterNames(pathName: string): string[] {
  const names = [...pathName.matchAll(/\{([^}]+)\}/g)].map((match) => match[1] as string)
  return [...new Set(names)]
}

function allPathParametersDefined(spec: OpenApiDocument): boolean {
  for (const [pathName, pathItem] of Object.entries(toRecord(spec.paths))) {
    if (!isObject(pathItem)) continue
    const pathParams = pathParameterNames(pathName)
    if (pathParams.length === 0) continue
    const shared = normalizeParameters(pathItem.parameters)
    for (const operation of rawOperationsForPath(pathItem)) {
      const parameters = mergeParameters(shared, normalizeParameters(operation.parameters))
      for (const pathParam of pathParams) {
        const found = parameters.some(
          (parameter) => parameter.in === 'path' && parameter.name === pathParam && parameter.required,
        )
        if (!found) return false
      }
    }
  }
  return true
}

function contentHasSchema(content: Record<string, unknown>): boolean {
  return Object.values(content).some((media) => isObject(media) && bool(media.schema))
}

function specHasAnySchema(spec: OpenApiDocument): boolean {
  if (
    nonEmptyRecord(toRecord(spec.components).schemas)
    || nonEmptyRecord(spec.definitions)
  ) {
    return true
  }
  for (const operation of rawOperations(spec)) {
    const requestContent = toRecord(toRecord(operation.requestBody).content)
    if (nonEmptyRecord(requestContent) && contentHasSchema(requestContent)) return true
    for (const response of Object.values(operationResponses(operation))) {
      if (isObject(response) && contentHasSchema(toRecord(response.content))) return true
      if (isObject(response) && bool(response.schema)) return true
    }
    for (const parameter of toList(operation.parameters)) {
      if (isObject(parameter) && bool(parameter.schema)) return true
    }
  }
  return false
}

function specHasExamples(spec: OpenApiDocument): boolean {
  if (nonEmptyRecord(toRecord(spec.components).examples)) return true
  for (const operation of rawOperations(spec)) {
    if (extractRequestExample(operation) || extractResponseExample(operation)) return true
  }
  return false
}

// ---- Avaliadores ----

/** Quality de REST quando não há spec anexada. */
export function emptyRestQuality(message: string): RestQuality {
  return {
    score: 0,
    status: 'missing',
    passed: 0,
    total: 0,
    checks: [
      {
        id: 'openapi_document',
        label: 'Documento OpenAPI',
        status: 'error',
        severity: 'high',
        message,
      },
    ],
  }
}

/** Avalia 14 checks de qualidade REST com score 0–100. */
export function evaluateRestQuality(
  spec: OpenApiDocument,
  operations: OperationMeta[],
  servers: ServerMeta[],
): RestQuality {
  const checks: RestQualityCheck[] = []
  const add = (
    id: string,
    label: string,
    passed: boolean,
    message: string,
    severity: RestQualityCheck['severity'] = 'medium',
  ): void => {
    checks.push({ id, label, status: passed ? 'pass' : 'warning', severity, message })
  }

  const info = toRecord(spec.info)
  const allHttps = servers.length > 0 && servers.every((server) => server.url.toLowerCase().startsWith('https://'))

  add('info_title', 'Nome da API', bool(info.title), 'Declare info.title para discovery consistente.', 'high')
  add('info_version', 'Versao da API', bool(info.version), 'Declare info.version para consumo versionado.', 'high')
  add('servers', 'Servers publicados', servers.length > 0, 'Declare servers com host do ambiente.', 'high')
  add('servers_https', 'Servers HTTPS', allHttps, 'Use HTTPS em todos os servers publicados.', 'high')
  add('paths', 'Paths REST', isObject(spec.paths) && Object.keys(spec.paths).length > 0, 'Declare paths REST consumiveis.', 'high')
  add('operations', 'Operacoes HTTP', operations.length > 0, 'Declare metodos HTTP documentados.', 'high')
  add('operation_summary', 'Resumo por operacao', allOperationsHaveSummary(operations), 'Cada operacao deve ter summary claro para desenvolvedores.')
  add('operation_id', 'OperationId', allRawOperationsHave(spec, 'operationId'), 'Cada operacao deve ter operationId unico para SDKs, testes e rastreabilidade.')
  add('responses', 'Responses obrigatorias', allRawOperationsHaveResponses(spec), 'Cada operacao deve declarar responses conforme OpenAPI.', 'high')
  add('success_response', 'Resposta de sucesso', allRawOperationsHaveStatusClass(spec, 2), 'Cada operacao deve declarar ao menos uma resposta 2xx.')
  add('error_response', 'Erros documentados', allRawOperationsHaveErrorResponse(spec), 'Documente 4xx/5xx ou default para contrato REST e tratamento de falhas.')
  add('path_parameters', 'Path params definidos', allPathParametersDefined(spec), 'Parametros em {path} devem existir como in:path e required:true.', 'high')
  add('security', 'Seguranca declarada', bool(spec.security) || anyRawOperationHas(spec, 'security'), 'Declare securitySchemes/security para explicitar autenticacao.', 'high')
  add('tags', 'Tags de dominio', allOperationsHaveTags(operations), 'Use tags para agrupar operacoes por recurso/dominio no Swagger UI.')

  const passed = checks.filter((check) => check.status === 'pass').length
  const total = checks.length
  const score = total > 0 ? Math.round((passed / total) * 100) : 0

  return {
    score,
    status: score >= 90 ? 'good' : score >= 70 ? 'attention' : 'needs-work',
    passed,
    total,
    checks,
  }
}

/** Quality gate de publicação: 9 checks (6 obrigatórios, 3 opcionais). */
export function buildQualityGate(
  spec: OpenApiDocument | null,
  operations?: OperationMeta[],
  servers?: ServerMeta[],
): QualityGate {
  const ops = spec ? operations ?? extractOperationMetadata(spec) : []
  const srv = spec ? servers ?? extractServers(spec) : []
  const checks: QualityGateCheck[] = []
  const add = (id: string, label: string, passed: boolean, message: string, required = true): void => {
    checks.push({ id, label, status: passed ? 'pass' : 'fail', required, message })
  }

  const hasDocument = isObject(spec) && (bool(spec.openapi) || bool(spec.swagger))
  add('openapi_document', 'OpenAPI/Swagger valido', hasDocument, 'A API publicada precisa declarar openapi ou swagger.')
  add('servers', 'Servers declarados', srv.length > 0, 'A API publicada precisa declarar servers para resolver ambiente e sandbox.')
  add('paths', 'Paths e operacoes', isObject(spec?.paths) && Object.keys(spec.paths).length > 0 && ops.length > 0, 'A API publicada precisa declarar paths e metodos HTTP.')
  add('security', 'Security declarado', spec ? bool(spec.security) || anyRawOperationHas(spec, 'security') : false, 'A API publicada precisa declarar security global ou por operacao.')
  add('responses', 'Responses declaradas', spec ? allRawOperationsHaveResponses(spec) : false, 'Toda operacao publicada precisa declarar responses.')
  add('schemas', 'Schemas minimos', spec ? specHasAnySchema(spec) : false, 'A API publicada precisa declarar schemas em components, definitions, requestBody ou responses.')
  add('api_products', 'Products vinculados', spec ? extractSpecApiProducts(spec).length > 0 : false, 'Declare x-apigee-products para o registry cruzar o catalogo e o Apigee sem depender de triagem manual.', false)
  add('tags', 'Tags de dominio', ops.length > 0 && allOperationsHaveTags(ops), 'Operacoes sem tags entram como alerta de governanca.', false)
  add('examples', 'Examples', spec ? specHasExamples(spec) : false, 'Examples ajudam SDKs, Try It Out e validacao de contrato.', false)

  const passed = checks.filter((check) => check.status === 'pass').length
  const failedRequired = checks.filter((check) => check.status !== 'pass' && check.required).length
  const requiredTotal = checks.filter((check) => check.required).length

  return {
    status: failedRequired === 0 ? 'pass' : 'fail',
    score: checks.length > 0 ? Math.round((passed / checks.length) * 100) : 0,
    passed,
    total: checks.length,
    failedRequired,
    requiredTotal,
    checks,
  }
}
