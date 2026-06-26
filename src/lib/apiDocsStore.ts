import { eq, or } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/db'
import { apiDocVersions, apiDocs } from '@/db/api_docs_schema'
import { HTTP_LIMITS } from './constants'
import { apidocs, type Apidoc } from './content/apidocs'
import { parseSpec as parseSpecDocument } from './spec/parse'
import { extractServers } from './spec/extract'
import { buildQualityGate } from './spec/quality'
import { bool, toRecord } from './spec/coerce'
import type { OpenApiDocument } from './spec/types'

const HML_GATEWAY_HOST = 'api-gateway-01-hml.dasa.com.br'
const HML_GATEWAY_URL = `https://${HML_GATEWAY_HOST}`
const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,199}$/
const PRODUCT_RE = /^[a-zA-Z0-9._-]{1,120}$/

export type ApiDocQuality = {
  status: 'pass' | 'fail'
  errors: string[]
  warnings: string[]
  pathCount: number
  serverUrls: string[]
}

export type ApiDocRecord = {
  id: string
  storageId: string
  legacyNid: number | null
  slug: string
  title: string
  summary: string
  body: string
  apiProducts: string[]
  categories: string[]
  imageUrl: string | null
  openapiSpec: string | null
  isPublished: boolean
  hasSpec: boolean
  version: number
  createdAt: string
  updatedAt: string
  updatedBy: string
  source: 'generated' | 'mysql' | 'memory'
  quality: ApiDocQuality
}

export type ApiDocWriteInput = {
  slug: string
  title: string
  summary: string
  body: string
  apiProducts: string[]
  categories: string[]
  imageUrl: string | null
  openapiSpec: string | null
  isPublished: boolean
}

export type ApiDocPatchInput = Partial<ApiDocWriteInput>

export type ApiDocStore = {
  list(): Promise<ApiDocRecord[]>
  findByPublicId(id: string): Promise<ApiDocRecord | null>
  create(input: ApiDocWriteInput, actorId: string): Promise<ApiDocRecord>
  update(
    publicId: string,
    patch: ApiDocPatchInput,
    actorId: string,
    base?: ApiDocRecord,
  ): Promise<ApiDocRecord>
}

export class ApiDocsStoreError extends Error {
  override readonly name = 'ApiDocsStoreError'
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly details?: Record<string, string>,
    override readonly cause?: unknown,
  ) {
    super(message)
  }
}

const productSchema = z.string().trim().regex(PRODUCT_RE, 'API product invalido.')
const categorySchema = z.string().trim().min(1).max(120)

const createSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(SAFE_SLUG_RE, 'Slug invalido.'),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().max(500).default(''),
  body: z.string().max(20_000).default(''),
  apiProducts: z.array(productSchema).max(50).default([]),
  categories: z.array(categorySchema).max(50).default([]),
  imageUrl: z
    .string()
    .trim()
    .max(1024)
    .refine(
      (value) => value === '' || /^(https:\/\/|\/)/.test(value),
      'imageUrl deve ser HTTPS absoluto ou caminho relativo.',
    )
    .nullish(),
  openapiSpec: z.string().max(HTTP_LIMITS.MAX_SPEC_BYTES).nullish(),
  isPublished: z.boolean().default(false),
}).strict()

const patchSchema = createSchema.partial().strict()

function normalizeSpec(spec: string | null | undefined): string | null {
  if (spec === undefined || spec === null) return null
  const trimmed = spec.trim()
  return trimmed === '' ? null : trimmed
}

function dedupeProducts(products: string[]): string[] {
  return [...new Set(products.map((p) => p.trim()).filter(Boolean))]
}

function dedupeCategories(categories: string[]): string[] {
  return [...new Set(categories.map((c) => c.trim()).filter(Boolean))]
}

function normalizeOptionalUrl(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function qualityForSpec(openapiSpec: string | null, isPublished: boolean): ApiDocQuality {
  const parsed = openapiSpec ? parseSpecDocument(openapiSpec) : null
  return qualityFromParsed(parsed, openapiSpec, isPublished)
}

// Avalia a qualidade a partir de um objeto JÁ parseado, sem reparsear o texto.
// Permite que assertPublishable parseie a spec UMA vez e reuse o mesmo objeto
// tanto aqui quanto em buildQualityGate (#35 — antes eram 2 parses por save de
// spec publicada, sobre texto que pode chegar a 4 MiB). `openapiSpec` distingue
// "sem spec" (parsed null por ausência) de "spec presente mas malformada".
function qualityFromParsed(
  parsed: OpenApiDocument | null,
  openapiSpec: string | null,
  isPublished: boolean,
): ApiDocQuality {
  const errors: string[] = []
  const warnings: string[] = []

  if (!openapiSpec) {
    if (isPublished) errors.push('Publicacao exige uma especificacao OpenAPI.')
    return {
      status: errors.length === 0 ? 'pass' : 'fail',
      errors,
      warnings,
      pathCount: 0,
      serverUrls: [],
    }
  }

  if (!parsed) {
    errors.push('OpenAPI invalida ou YAML/JSON malformado.')
    return { status: 'fail', errors, warnings, pathCount: 0, serverUrls: [] }
  }

  const pathCount = Object.keys(toRecord(parsed.paths)).length
  const serverUrls = extractServers(parsed).map((server) => server.url)
  if (pathCount === 0) errors.push('OpenAPI precisa declarar ao menos um path.')
  if (serverUrls.length === 0) {
    errors.push('OpenAPI precisa declarar servers HML.')
  }
  if (serverUrls.some((url) => /dev|prd|prod/i.test(url))) {
    errors.push('OpenAPI nao pode apontar para DEV/PRD/PROD neste corte HML-only.')
  }
  if (serverUrls.some((url) => !url.startsWith(HML_GATEWAY_URL))) {
    errors.push(`OpenAPI deve usar ${HML_GATEWAY_HOST} como gateway HML.`)
  }

  return {
    status: errors.length === 0 ? 'pass' : 'fail',
    errors,
    warnings,
    pathCount,
    serverUrls,
  }
}

/**
 * Valida a entrada de spec já no save (não só na publicação): rejeita texto
 * não interpretável ou que não declare `openapi`/`swagger` e `paths`. Rascunho
 * pode ficar incompleto, mas uma spec anexada precisa ser uma OpenAPI válida.
 */
function validateSpecInput(openapiSpec: string): void {
  const parsed = parseSpecDocument(openapiSpec)
  if (!parsed) {
    throw new ApiDocsStoreError('Validacao do API Doc falhou.', 422, {
      spec: 'Nao foi possivel interpretar a especificacao OpenAPI.',
    })
  }
  if (!bool(parsed.openapi) && !bool(parsed.swagger)) {
    throw new ApiDocsStoreError('Validacao do API Doc falhou.', 422, {
      spec: 'A especificacao deve declarar openapi ou swagger.',
    })
  }
  if (Object.keys(toRecord(parsed.paths)).length === 0) {
    throw new ApiDocsStoreError('Validacao do API Doc falhou.', 422, {
      spec: 'A especificacao deve declarar paths.',
    })
  }
}

function normalizeCreateInput(raw: unknown): ApiDocWriteInput {
  const parsed = createSchema.safeParse(raw)
  if (!parsed.success) throw validationError(parsed.error)
  const input: ApiDocWriteInput = {
    ...parsed.data,
    apiProducts: dedupeProducts(parsed.data.apiProducts),
    categories: dedupeCategories(parsed.data.categories),
    imageUrl: normalizeOptionalUrl(parsed.data.imageUrl),
    openapiSpec: normalizeSpec(parsed.data.openapiSpec),
  }
  if (input.openapiSpec !== null) validateSpecInput(input.openapiSpec)
  return input
}

function normalizePatchInput(raw: unknown): ApiDocPatchInput {
  const parsed = patchSchema.safeParse(raw)
  if (!parsed.success) throw validationError(parsed.error)
  const out: ApiDocPatchInput = { ...parsed.data }
  if (out.apiProducts) out.apiProducts = dedupeProducts(out.apiProducts)
  if (out.categories) out.categories = dedupeCategories(out.categories)
  if ('imageUrl' in out) out.imageUrl = normalizeOptionalUrl(out.imageUrl)
  if ('openapiSpec' in out) out.openapiSpec = normalizeSpec(out.openapiSpec)
  if (out.openapiSpec) validateSpecInput(out.openapiSpec)
  return out
}

function validationError(err: z.ZodError): ApiDocsStoreError {
  const details: Record<string, string> = {}
  for (const issue of err.issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : '_form'
    details[field] = issue.message.slice(0, 200)
  }
  return new ApiDocsStoreError('Validacao do API Doc falhou.', 422, details, err)
}

function assertPublishable(input: ApiDocWriteInput): ApiDocQuality {
  // Parse único reusado pelos dois gates (servers/HML + completude OpenAPI):
  // evita parsear o mesmo texto duas vezes a cada save de spec publicada (#35).
  const parsed = input.openapiSpec ? parseSpecDocument(input.openapiSpec) : null
  const quality = qualityFromParsed(parsed, input.openapiSpec, input.isPublished)
  if (input.isPublished && quality.status === 'fail') {
    throw new ApiDocsStoreError('Quality gate OpenAPI falhou.', 422, {
      openapi: quality.errors.join(' '),
    })
  }
  // Gate de publicação por completude OpenAPI (checks obrigatórios): só barra
  // ao publicar — rascunhos podem ficar incompletos.
  if (input.isPublished) {
    const gate = buildQualityGate(parsed)
    if (gate.failedRequired > 0) {
      const blocked = gate.checks
        .filter((check) => check.status !== 'pass' && check.required)
        .map((check) => check.message)
        .join(' ')
      throw new ApiDocsStoreError('Quality gate de publicacao falhou.', 422, { spec: blocked })
    }
  }
  return quality
}

function generatedToRecord(doc: Apidoc): ApiDocRecord {
  const now = new Date(0).toISOString()
  return {
    id: String(doc.nid),
    storageId: `generated:${doc.nid}`,
    legacyNid: doc.nid,
    slug: doc.slug,
    title: doc.title,
    summary: doc.summary,
    body: doc.body,
    apiProducts: [...doc.apiProducts],
    categories: [],
    imageUrl: null,
    openapiSpec: null,
    isPublished: doc.isPublished,
    hasSpec: doc.hasSpec,
    version: 1,
    createdAt: now,
    updatedAt: now,
    updatedBy: 'generated',
    source: 'generated',
    quality: qualityForSpec(null, false),
  }
}

function publicId(row: { id: number; legacyNid: number | null }): string {
  return String(row.legacyNid ?? row.id)
}

function parseStringArray(json: string | null): string[] {
  if (!json) return []
  try {
    const parsed = JSON.parse(json) as unknown
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function rowToRecord(row: {
  id: number
  legacyNid: number | null
  slug: string
  title: string
  summary: string
  body: string
  apiProductsJson: string
  categoriesJson: string | null
  imageUrl: string | null
  openapiSpec: string | null
  isPublished: number
  version: number
  createdAt: Date
  updatedAt: Date
  updatedBy: string
}): ApiDocRecord {
  const isPublished = row.isPublished === 1
  const quality = qualityForSpec(row.openapiSpec, isPublished)
  return {
    id: publicId(row),
    storageId: String(row.id),
    legacyNid: row.legacyNid,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    body: row.body,
    apiProducts: parseStringArray(row.apiProductsJson),
    categories: parseStringArray(row.categoriesJson),
    imageUrl: row.imageUrl ?? null,
    openapiSpec: row.openapiSpec,
    isPublished,
    hasSpec: row.openapiSpec !== null && quality.status === 'pass',
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.updatedBy,
    source: 'mysql',
    quality,
  }
}

function snapshot(record: ApiDocRecord): string {
  return JSON.stringify({
    id: record.id,
    legacyNid: record.legacyNid,
    slug: record.slug,
    title: record.title,
    summary: record.summary,
    body: record.body,
    apiProducts: record.apiProducts,
    categories: record.categories,
    imageUrl: record.imageUrl,
    openapiSpec: record.openapiSpec,
    isPublished: record.isPublished,
    version: record.version,
    updatedAt: record.updatedAt,
    updatedBy: record.updatedBy,
  })
}

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/api_docs/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

export class InMemoryApiDocStore implements ApiDocStore {
  private readonly records = new Map<string, ApiDocRecord>()
  private nextId = 1000

  constructor(seed: ApiDocRecord[] = []) {
    for (const record of seed) this.records.set(record.id, { ...record, source: 'memory' })
  }

  static seeded(): InMemoryApiDocStore {
    return new InMemoryApiDocStore(apidocs.map(generatedToRecord))
  }

  async list(): Promise<ApiDocRecord[]> {
    return [...this.records.values()].sort((a, b) => Number(a.id) - Number(b.id))
  }

  async findByPublicId(id: string): Promise<ApiDocRecord | null> {
    return this.records.get(id) ?? null
  }

  async create(input: ApiDocWriteInput, actorId: string): Promise<ApiDocRecord> {
    if ([...this.records.values()].some((r) => r.slug === input.slug)) {
      throw new ApiDocsStoreError('Slug ja existe.', 409, { slug: 'duplicado' })
    }
    const now = new Date().toISOString()
    const id = String(this.nextId++)
    const record: ApiDocRecord = {
      id,
      storageId: id,
      legacyNid: null,
      ...input,
      hasSpec: input.openapiSpec !== null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: actorId,
      source: 'memory',
      quality: qualityForSpec(input.openapiSpec, input.isPublished),
    }
    this.records.set(id, record)
    return record
  }

  async update(
    publicIdValue: string,
    patch: ApiDocPatchInput,
    actorId: string,
    base?: ApiDocRecord,
  ): Promise<ApiDocRecord> {
    const current = this.records.get(publicIdValue) ?? base
    if (!current) throw new ApiDocsStoreError('API Doc nao encontrado.', 404)
    if (
      patch.slug
      && [...this.records.values()].some((r) => r.id !== publicIdValue && r.slug === patch.slug)
    ) {
      throw new ApiDocsStoreError('Slug ja existe.', 409, { slug: 'duplicado' })
    }
    const nextInput: ApiDocWriteInput = {
      slug: patch.slug ?? current.slug,
      title: patch.title ?? current.title,
      summary: patch.summary ?? current.summary,
      body: patch.body ?? current.body,
      apiProducts: patch.apiProducts ?? current.apiProducts,
      categories: patch.categories ?? current.categories,
      imageUrl: 'imageUrl' in patch ? (patch.imageUrl ?? null) : current.imageUrl,
      openapiSpec: 'openapiSpec' in patch ? (patch.openapiSpec ?? null) : current.openapiSpec,
      isPublished: patch.isPublished ?? current.isPublished,
    }
    const quality = assertPublishable(nextInput)
    const now = new Date().toISOString()
    const record: ApiDocRecord = {
      ...current,
      ...nextInput,
      hasSpec: nextInput.openapiSpec !== null && quality.status === 'pass',
      version: current.version + 1,
      updatedAt: now,
      updatedBy: actorId,
      source: 'memory',
      quality,
    }
    this.records.set(publicIdValue, record)
    return record
  }
}

export class MysqlApiDocStore implements ApiDocStore {
  async list(): Promise<ApiDocRecord[]> {
    const rows = await getDb().select().from(apiDocs)
    return rows.map(rowToRecord)
  }

  async findByPublicId(id: string): Promise<ApiDocRecord | null> {
    const idNum = Number.parseInt(id, 10)
    if (!Number.isFinite(idNum) || idNum <= 0) return null
    const rows = await getDb()
      .select()
      .from(apiDocs)
      .where(or(eq(apiDocs.id, idNum), eq(apiDocs.legacyNid, idNum)))
      .limit(1)
    const row = rows[0]
    return row ? rowToRecord(row) : null
  }

  async create(input: ApiDocWriteInput, actorId: string): Promise<ApiDocRecord> {
    assertPublishable(input)
    const now = new Date()
    const result = await getDb()
      .insert(apiDocs)
      .values({
        slug: input.slug,
        title: input.title,
        summary: input.summary,
        body: input.body,
        apiProductsJson: JSON.stringify(input.apiProducts),
        categoriesJson: JSON.stringify(input.categories),
        imageUrl: input.imageUrl,
        openapiSpec: input.openapiSpec,
        isPublished: input.isPublished ? 1 : 0,
        version: 1,
        createdAt: now,
        updatedAt: now,
        updatedBy: actorId,
      })
      .catch(sqlDuplicateToConflict)
    const insertId = (result as unknown as Array<{ insertId: number }>)[0]?.insertId
    if (!insertId) throw new Error('MysqlApiDocStore.create: insertId missing')
    const created = await this.findByPublicId(String(insertId))
    if (!created) throw new Error('MysqlApiDocStore.create: inserted row missing')
    await this.insertVersion(created, actorId)
    return created
  }

  async update(
    publicIdValue: string,
    patch: ApiDocPatchInput,
    actorId: string,
    base?: ApiDocRecord,
  ): Promise<ApiDocRecord> {
    const current = await this.findByPublicId(publicIdValue)
    if (!current && !base) throw new ApiDocsStoreError('API Doc nao encontrado.', 404)
    if (!current && base) return this.createOverride(publicIdValue, base, patch, actorId)
    if (!current) throw new ApiDocsStoreError('API Doc nao encontrado.', 404)

    const nextInput = mergePatch(current, patch)
    assertPublishable(nextInput)
    const nextVersion = current.version + 1
    const now = new Date()
    const storageId = Number.parseInt(current.storageId, 10)
    await getDb()
      .update(apiDocs)
      .set({
        slug: nextInput.slug,
        title: nextInput.title,
        summary: nextInput.summary,
        body: nextInput.body,
        apiProductsJson: JSON.stringify(nextInput.apiProducts),
        categoriesJson: JSON.stringify(nextInput.categories),
        imageUrl: nextInput.imageUrl,
        openapiSpec: nextInput.openapiSpec,
        isPublished: nextInput.isPublished ? 1 : 0,
        version: nextVersion,
        updatedAt: now,
        updatedBy: actorId,
      })
      .where(eq(apiDocs.id, storageId))

    const updated = await this.findByPublicId(current.id)
    if (!updated) throw new Error('MysqlApiDocStore.update: updated row missing')
    await this.insertVersion(updated, actorId)
    return updated
  }

  private async createOverride(
    publicIdValue: string,
    base: ApiDocRecord,
    patch: ApiDocPatchInput,
    actorId: string,
  ): Promise<ApiDocRecord> {
    const nextInput = mergePatch(base, patch)
    assertPublishable(nextInput)
    const legacyNid = Number.parseInt(publicIdValue, 10)
    const now = new Date()
    const result = await getDb()
      .insert(apiDocs)
      .values({
        legacyNid: Number.isFinite(legacyNid) ? legacyNid : null,
        slug: nextInput.slug,
        title: nextInput.title,
        summary: nextInput.summary,
        body: nextInput.body,
        apiProductsJson: JSON.stringify(nextInput.apiProducts),
        categoriesJson: JSON.stringify(nextInput.categories),
        imageUrl: nextInput.imageUrl,
        openapiSpec: nextInput.openapiSpec,
        isPublished: nextInput.isPublished ? 1 : 0,
        version: base.version + 1,
        createdAt: now,
        updatedAt: now,
        updatedBy: actorId,
      })
      .catch(sqlDuplicateToConflict)
    const insertId = (result as unknown as Array<{ insertId: number }>)[0]?.insertId
    if (!insertId) throw new Error('MysqlApiDocStore.createOverride: insertId missing')
    const created = await this.findByPublicId(publicIdValue)
    if (!created) throw new Error('MysqlApiDocStore.createOverride: inserted row missing')
    await this.insertVersion(created, actorId)
    return created
  }

  private async insertVersion(record: ApiDocRecord, actorId: string): Promise<void> {
    const storageId = Number.parseInt(record.storageId, 10)
    await getDb().insert(apiDocVersions).values({
      apiDocId: storageId,
      version: record.version,
      snapshotJson: snapshot(record),
      createdAt: new Date(),
      createdBy: actorId,
    })
  }
}

function mergePatch(current: ApiDocRecord, patch: ApiDocPatchInput): ApiDocWriteInput {
  return {
    slug: patch.slug ?? current.slug,
    title: patch.title ?? current.title,
    summary: patch.summary ?? current.summary,
    body: patch.body ?? current.body,
    apiProducts: patch.apiProducts ?? current.apiProducts,
    categories: patch.categories ?? current.categories,
    imageUrl: 'imageUrl' in patch ? (patch.imageUrl ?? null) : current.imageUrl,
    openapiSpec: 'openapiSpec' in patch ? (patch.openapiSpec ?? null) : current.openapiSpec,
    isPublished: patch.isPublished ?? current.isPublished,
  }
}

let overrideStore: ApiDocStore | null = null
let memoryStore: InMemoryApiDocStore | null = null

export function __setApiDocsStoreForTests(store: ApiDocStore | null): void {
  overrideStore = store
  memoryStore = null
}

function getApiDocsStore(): ApiDocStore {
  if (overrideStore) return overrideStore
  if (process.env.DATABASE_URL) return new MysqlApiDocStore()
  if (process.env.NODE_ENV !== 'production') {
    memoryStore ??= new InMemoryApiDocStore()
    return memoryStore
  }
  return new MysqlApiDocStore()
}

function mergeGeneratedAndStored(stored: ApiDocRecord[]): ApiDocRecord[] {
  const byId = new Map(apidocs.map((doc) => [String(doc.nid), generatedToRecord(doc)]))
  const bySlug = new Map([...byId.values()].map((record) => [record.slug, record.id]))

  for (const record of stored) {
    const legacyId = record.legacyNid !== null ? String(record.legacyNid) : null
    const slugId = bySlug.get(record.slug)
    const key = legacyId ?? slugId ?? record.id
    byId.set(key, record)
    bySlug.set(record.slug, key)
  }

  return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id))
}

async function safeListStored(store: ApiDocStore): Promise<ApiDocRecord[]> {
  try {
    return await store.list()
  } catch (err) {
    if (isMissingTable(err)) return []
    throw err
  }
}

export async function listApiDocsForAdmin(): Promise<ApiDocRecord[]> {
  const store = getApiDocsStore()
  const stored = await safeListStored(store)
  if (overrideStore && store instanceof InMemoryApiDocStore) return stored
  return mergeGeneratedAndStored(stored)
}

export async function listPublishedApiDocs(): Promise<ApiDocRecord[]> {
  return (await listApiDocsForAdmin()).filter((doc) => doc.isPublished)
}

export async function getApiDocForAdmin(id: string): Promise<ApiDocRecord | null> {
  const stored = await safeFindStored(id)
  if (stored) return stored
  const generated = apidocs.find((doc) => String(doc.nid) === id || doc.slug === id)
  return generated ? generatedToRecord(generated) : null
}

export async function getApiDocByIdOrSlug(id: string, slug: string): Promise<ApiDocRecord | null> {
  const records = await listApiDocsForAdmin()
  return records.find((doc) => doc.id === id || doc.slug === slug) ?? null
}

async function safeFindStored(id: string): Promise<ApiDocRecord | null> {
  try {
    return await getApiDocsStore().findByPublicId(id)
  } catch (err) {
    if (isMissingTable(err)) return null
    throw err
  }
}

export async function createApiDocForAdmin(raw: unknown, actorId: string): Promise<ApiDocRecord> {
  const input = normalizeCreateInput(raw)
  assertPublishable(input)
  try {
    return await getApiDocsStore().create(input, actorId)
  } catch (err) {
    if (isMissingTable(err)) {
      throw new ApiDocsStoreError('Tabela api_docs ainda nao aplicada em HML.', 503)
    }
    throw err
  }
}

export async function updateApiDocForAdmin(id: string, raw: unknown, actorId: string): Promise<ApiDocRecord> {
  const patch = normalizePatchInput(raw)
  const base = await getApiDocForAdmin(id)
  if (!base) throw new ApiDocsStoreError('API Doc nao encontrado.', 404)
  try {
    return await getApiDocsStore().update(id, patch, actorId, base)
  } catch (err) {
    if (isMissingTable(err)) {
      throw new ApiDocsStoreError('Tabela api_docs ainda nao aplicada em HML.', 503)
    }
    throw err
  }
}

export function apiDocToCatalogItem(doc: ApiDocRecord) {
  return {
    id: doc.id,
    slug: doc.slug,
    title: doc.title,
    summary: doc.summary,
    apiProducts: [...doc.apiProducts],
    categories: [...doc.categories],
    updatedAt: doc.updatedAt,
  }
}

export function sqlDuplicateToConflict(err: unknown): never {
  const code = (err as { code?: unknown })?.code
  if (code === 'ER_DUP_ENTRY') {
    throw new ApiDocsStoreError('Slug ou legacy_nid ja existe.', 409)
  }
  throw err
}
