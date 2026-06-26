import 'server-only'
import yaml from 'js-yaml'
import { bool, str, strList, toList, toRecord, trimmed } from './coerce'
import type { OpenApiDocument, ParameterMeta, SchemaNode } from './types'

/** Métodos HTTP reconhecidos como operações dentro de um path item. */
export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

/** Teto de tamanho do documento — defesa contra exaustão de memória no parser. */
export const MAX_SPEC_BYTES = 4 * 1024 * 1024 // 4 MiB
/**
 * Teto de referências de alias YAML aceitas (defesa-em-camadas, não barreira
 * absoluta). `js-yaml` compartilha referências em vez de copiar, então o `load`
 * em si não estoura; o risco real é a expansão ao serializar
 * (`stringifyExample`/`JSON.stringify`). Um punhado de aliases em cascata
 * (`&a`,`&b:[*a,*a]`,…) gera explosão exponencial com poucas ocorrências, então
 * este contador NÃO detém todos os casos — o limite primário é `MAX_SPEC_BYTES`.
 * Aceitável porque as specs são curadas pelo admin (não entrada pública).
 */
export const MAX_YAML_ALIASES = 128
/** Profundidade máxima ao normalizar schemas aninhados. */
export const MAX_SCHEMA_DEPTH = 6

/** Conta referências de alias (`*nome`) no texto YAML, ignorando o resto. */
function countYamlAliases(content: string): number {
  const matches = content.match(/(?:^|[\s,[{])\*[A-Za-z0-9_-]+/gm)
  return matches ? matches.length : 0
}

/**
 * Carrega um documento OpenAPI/Swagger de texto YAML ou JSON (YAML é superset
 * de JSON, então um caminho cobre ambos). Retorna `null` para entrada vazia,
 * com aliases demais, malformada ou que não resolva para um objeto.
 *
 * Lança apenas quando o tamanho excede o limite — sinalizando ao chamador uma
 * entrada hostil em vez de mascarar como spec inválida.
 */
export function parseSpec(content: string | null | undefined): OpenApiDocument | null {
  if (!content) return null
  if (content.length > MAX_SPEC_BYTES) {
    throw new Error('Especificação excede o limite máximo permitido.')
  }
  if (countYamlAliases(content) > MAX_YAML_ALIASES) return null
  try {
    const parsed = yaml.load(content, { json: true })
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    return parsed as OpenApiDocument
  } catch {
    return null
  }
}

/** Serializa um exemplo para string; strings passam direto, o resto vira JSON. */
export function stringifyExample(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return null
  }
}

/** Deriva o tipo declarado de um schema, considerando `$ref` e composições. */
export function schemaType(schema: Record<string, unknown>): string {
  if (bool(schema.type)) return str(schema.type)
  if (bool(schema.$ref)) return 'ref'
  for (const composition of ['oneOf', 'anyOf', 'allOf'] as const) {
    if (bool(schema[composition])) return composition
  }
  return 'object'
}

/**
 * Resolve uma referência local (`#/...`) navegando pelo documento. Suporta o
 * escape de JSON Pointer (`~1` → `/`, `~0` → `~`). Retorna `null` se a âncora
 * não for local ou não existir.
 */
export function resolveLocalRef(
  spec: OpenApiDocument,
  ref: string,
): Record<string, unknown> | null {
  if (!ref.startsWith('#/')) return null
  let current: unknown = spec
  for (const rawPart of ref.slice(2).split('/')) {
    const part = rawPart.replace(/~1/g, '/').replace(/~0/g, '~')
    if (current === null || typeof current !== 'object' || Array.isArray(current)) {
      return null
    }
    const record = current as Record<string, unknown>
    if (!Object.prototype.hasOwnProperty.call(record, part)) return null
    current = record[part]
  }
  return current !== null && typeof current === 'object' && !Array.isArray(current)
    ? (current as Record<string, unknown>)
    : null
}

/** Fusão recursiva onde os valores de `override` prevalecem (replace_recursive). */
function deepMerge(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(override)) {
    const prev = result[key]
    if (
      prev !== null && typeof prev === 'object' && !Array.isArray(prev)
      && value !== null && typeof value === 'object' && !Array.isArray(value)
    ) {
      result[key] = deepMerge(prev as Record<string, unknown>, value as Record<string, unknown>)
    } else {
      result[key] = value
    }
  }
  return result
}

/**
 * Normaliza um schema em uma árvore previsível, resolvendo `$ref` locais e
 * descendo por `properties`, `items` e composições até `MAX_SCHEMA_DEPTH`.
 * `seen` evita laços de referência circular.
 */
export function normalizeSchema(
  name: string,
  rawSchema: Record<string, unknown>,
  spec: OpenApiDocument = {},
  depth = 0,
  seen: Record<string, true> = {},
): SchemaNode {
  let schema = rawSchema
  let nextSeen = seen
  const originalRef = str(schema.$ref)
  if (originalRef !== '' && !seen[originalRef]) {
    const resolved = resolveLocalRef(spec, originalRef)
    if (resolved) {
      nextSeen = { ...seen, [originalRef]: true }
      const { $ref: _drop, ...overrides } = schema
      schema = deepMerge(resolved, overrides)
      schema.$ref = originalRef
    }
  }

  const required = strList(schema.required)
  const properties: SchemaNode[] = []
  if (depth < MAX_SCHEMA_DEPTH) {
    for (const [propName, propSchema] of Object.entries(toRecord(schema.properties))) {
      if (propSchema !== null && typeof propSchema === 'object' && !Array.isArray(propSchema)) {
        properties.push(
          normalizeSchema(propName, propSchema as Record<string, unknown>, spec, depth + 1, nextSeen),
        )
      }
    }
  }

  let items: SchemaNode | null = null
  const rawItems = schema.items
  if (rawItems !== null && typeof rawItems === 'object' && !Array.isArray(rawItems) && depth < MAX_SCHEMA_DEPTH) {
    items = normalizeSchema(`${name}[]`, rawItems as Record<string, unknown>, spec, depth + 1, nextSeen)
  }

  const compositions: Record<'oneOf' | 'anyOf' | 'allOf', SchemaNode[]> = {
    oneOf: [],
    anyOf: [],
    allOf: [],
  }
  for (const composition of ['oneOf', 'anyOf', 'allOf'] as const) {
    toList(schema[composition]).forEach((item, index) => {
      if (item !== null && typeof item === 'object' && !Array.isArray(item) && depth < MAX_SCHEMA_DEPTH) {
        compositions[composition].push(
          normalizeSchema(`${composition}_${index}`, item as Record<string, unknown>, spec, depth + 1, nextSeen),
        )
      }
    })
  }

  const itemsRecord = toRecord(schema.items)

  return {
    name,
    type: schemaType(schema),
    format: str(schema.format),
    description: trimmed(schema.description),
    required,
    enumValues: strList(schema.enum),
    ref: str(schema.$ref),
    itemsRef: str(itemsRecord.$ref),
    itemsType: str(itemsRecord.type),
    nullable: bool(schema.nullable),
    deprecated: bool(schema.deprecated),
    readOnly: bool(schema.readOnly),
    writeOnly: bool(schema.writeOnly),
    example: stringifyExample(schema.example),
    items,
    oneOf: compositions.oneOf,
    anyOf: compositions.anyOf,
    allOf: compositions.allOf,
    properties,
  }
}

/** Normaliza a lista de parâmetros de um path/operação. */
export function normalizeParameters(parameters: unknown): ParameterMeta[] {
  const items: ParameterMeta[] = []
  for (const parameter of toList(parameters)) {
    if (parameter === null || typeof parameter !== 'object' || Array.isArray(parameter)) continue
    const record = parameter as Record<string, unknown>
    if (!bool(record.name) || !bool(record.in)) continue
    const schemaRecord = toRecord(record.schema)
    const hasSchema = record.schema !== null && typeof record.schema === 'object' && !Array.isArray(record.schema)
    items.push({
      name: str(record.name),
      in: str(record.in),
      required: bool(record.required),
      description: trimmed(record.description),
      schema: hasSchema ? normalizeSchema(str(record.name), schemaRecord) : null,
      example: stringifyExample(record.example ?? schemaRecord.example ?? null),
    })
  }
  return items
}

/** Funde parâmetros compartilhados do path com os específicos da operação. */
export function mergeParameters(shared: ParameterMeta[], specific: ParameterMeta[]): ParameterMeta[] {
  const merged = new Map<string, ParameterMeta>()
  for (const parameter of [...shared, ...specific]) {
    merged.set(`${parameter.in}:${parameter.name}`, parameter)
  }
  return [...merged.values()]
}

/** Operações cruas (objetos de método) de um único path item. */
export function rawOperationsForPath(pathItem: Record<string, unknown>): Record<string, unknown>[] {
  const operations: Record<string, unknown>[] = []
  for (const [method, operation] of Object.entries(pathItem)) {
    if (operation === null || typeof operation !== 'object' || Array.isArray(operation)) continue
    if ((HTTP_METHODS as readonly string[]).includes(method.toUpperCase())) {
      operations.push(operation as Record<string, unknown>)
    }
  }
  return operations
}

/** Todas as operações cruas declaradas em `paths`. */
export function rawOperations(spec: OpenApiDocument): Record<string, unknown>[] {
  const operations: Record<string, unknown>[] = []
  for (const pathItem of Object.values(toRecord(spec.paths))) {
    if (pathItem !== null && typeof pathItem === 'object' && !Array.isArray(pathItem)) {
      operations.push(...rawOperationsForPath(pathItem as Record<string, unknown>))
    }
  }
  return operations
}
