import yaml from 'js-yaml'
import { extractServers } from '../spec/extract'
import type { OpenApiDocument } from '../spec/types'

// Helpers de parsing de spec OpenAPI/Swagger para o sandbox: parse YAML/JSON,
// busca de operação por path+method e resolução de template de path.

export type OpenApiSpec = {
  servers?: Array<{ url: string }>
  paths?: Record<string, Record<string, OpenApiOperation>>
}

export type OpenApiOperation = {
  operationId?: string
  summary?: string
  parameters?: Array<{ name: string; in: 'path' | 'query' | 'header' }>
  responses?: Record<string, unknown>
}

/**
 * Parse OpenAPI spec — aceita YAML ou JSON. Limita tamanho para defender
 * contra parser DoS (yaml.load com input enorme pode estourar memória).
 *
 * SVC-V2-07 fix (review 2026-06-16): `maxAliasCount` limita expansão de
 * YAML anchors recursivos (billion laughs / YAML bomb). Sem isso, atacante
 * pode mandar spec pequena (~10KiB) que expande pra centenas de MiB ao
 * resolver aliases, derrubando o processo Node.
 */
export const MAX_SPEC_BYTES = 4 * 1024 * 1024 // 4 MiB
export const MAX_YAML_ALIASES = 128 // rejeita chains de aliases > 128 nodos

export function parseSpec(content: string): OpenApiSpec | null {
  if (!content) return null
  if (content.length > MAX_SPEC_BYTES) {
    throw new Error('Spec excede o limite máximo permitido.')
  }
  try {
    // js-yaml 4+ aceita maxAliasCount em load options — bloqueia YAML bomb.
    // Se exceder, lança YAMLException (capturado abaixo, retorna null).
    const parsed = yaml.load(content, {
      json: true,
      // @ts-expect-error — maxAliasCount existe em js-yaml ≥4 mas types desatualizados
      maxAliasCount: MAX_YAML_ALIASES,
    })
    if (typeof parsed !== 'object' || parsed === null) return null
    return parsed as OpenApiSpec
  } catch {
    return null
  }
}

/**
 * Procura uma operação na spec por path+method (case-insensitive method).
 * Retorna null se não encontrar.
 */
export function findOperation(
  spec: OpenApiSpec,
  path: string,
  method: string,
): OpenApiOperation | null {
  const m = method.toLowerCase()
  const op = spec.paths?.[path]?.[m]
  return op ? (op as OpenApiOperation) : null
}

/**
 * Substitui placeholders `{name}` no path com valores de `params`.
 * Path com placeholder não-substituído (sem param) permanece literal e
 * o caller deve detectar `{` no resultado para rejeitar com 422.
 */
export function resolvePathTemplate(
  template: string,
  params: Record<string, string>,
): string {
  return template.replace(/\{([^}]+)\}/g, (_match, key: string) => {
    const value = params[key]
    if (value === undefined || value === '') return `{${key}}`
    return encodeURIComponent(value)
  })
}

/**
 * Lista de URLs de servidor declarados na spec, normalizadas (trim do `/` final).
 * Delega ao extrator do módulo `spec/` para herdar a inferência de servers do
 * Swagger 2.0 (host + basePath + schemes) quando `servers[]` está ausente
 * (SBX-SWAGGER2-INFER).
 */
export function listServerUrls(spec: OpenApiSpec): string[] {
  return extractServers(spec as unknown as OpenApiDocument)
    .map((s) => s.url.replace(/\/+$/, ''))
    .filter((s) => s !== '')
}

/**
 * Infere o environment (hml/dev/prd) a partir do host do server selecionado.
 * O fallback usa `isHmlPortal` (host do portal) — default `false` (→ 'dev'); o
 * chamador passa `true` quando o portal está em HML.
 */
export function inferEnvironmentFromServer(
  serverUrl: string,
  opts: { isHmlPortal?: boolean } = {},
): string {
  let host: string
  try {
    host = new URL(serverUrl).hostname.toLowerCase()
  } catch {
    host = serverUrl.toLowerCase()
  }
  if (host.includes('-hml') || host.includes('.hml.')) return 'hml'
  if (host.includes('-dev') || host.includes('.dev.')) return 'dev'
  if (host.includes('-prd') || host.includes('.prd.') || host.includes('prod')) return 'prd'
  return opts.isHmlPortal ? 'hml' : 'dev'
}

/**
 * Reduz uma URL ao essencial `scheme://host[:porta]/path`, descartando query,
 * fragment e credenciais embutidas (user:pass). URL malformada → string vazia.
 */
export function sanitizeUrlForOutput(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return ''
  }
  const port = parsed.port !== '' ? `:${parsed.port}` : ''
  return `${parsed.protocol}//${parsed.hostname}${port}${parsed.pathname}`
}

/**
 * Codifica os pares chave/valor da query string em RFC 3986 (espaço → `%20`,
 * diferente do `+` do `application/x-www-form-urlencoded`) — SBX-URL-BUILD.
 */
export function buildSandboxQueryString(query: Record<string, string>): string {
  return Object.entries(query)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
}
