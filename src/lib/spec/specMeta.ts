import 'server-only'
import { str, toRecord } from './coerce'
import {
  extractCanonicalSource,
  extractGovernance,
  extractOperationMetadata,
  extractSchemas,
  extractServers,
  extractSpecApiProducts,
  extractTags,
  extractWebhookMetadata,
} from './extract'
import { parseSpec } from './parse'
import { buildQualityGate, emptyRestQuality, evaluateRestQuality } from './quality'
import type { Governance, OpenApiDocument, SpecMeta } from './types'

const NO_SPEC_MESSAGE = 'Sem OpenAPI/Swagger anexado.'

/** Governança padrão quando não há especificação. */
export function emptyGovernance(): Governance {
  return {
    deprecatedOperations: 0,
    securitySchemeCount: 0,
    webhookCount: 0,
    policies: [],
    quotas: [],
    slas: [],
    extensions: {},
  }
}

/** Metadado vazio para itens sem especificação anexada. */
export function emptySpecMeta(): SpecMeta {
  return {
    openapi: '',
    version: '',
    servers: [],
    operations: [],
    tags: [],
    schemas: [],
    webhooks: [],
    governance: emptyGovernance(),
    apigeeProducts: [],
    canonicalSource: '',
    restQuality: emptyRestQuality(NO_SPEC_MESSAGE),
    qualityGate: buildQualityGate(null),
  }
}

/** Monta o `spec_meta` completo de um documento já parseado (ou vazio se `null`). */
export function buildSpecMeta(spec: OpenApiDocument | null): SpecMeta {
  if (!spec) return emptySpecMeta()

  const servers = extractServers(spec)
  const operations = extractOperationMetadata(spec)
  const webhooks = extractWebhookMetadata(spec)

  return {
    openapi: str(spec.openapi ?? spec.swagger ?? ''),
    version: str(toRecord(spec.info).version),
    servers,
    operations,
    tags: extractTags(spec),
    schemas: extractSchemas(spec),
    webhooks,
    governance: extractGovernance(spec, operations, webhooks),
    apigeeProducts: extractSpecApiProducts(spec),
    canonicalSource: extractCanonicalSource(spec),
    restQuality: evaluateRestQuality(spec, operations, servers),
    qualityGate: buildQualityGate(spec, operations, servers),
  }
}

/** Parseia texto YAML/JSON e monta o `spec_meta`; entrada vazia → metadado vazio. */
export function parseSpecMeta(raw: string | null | undefined): SpecMeta {
  return buildSpecMeta(parseSpec(raw))
}
