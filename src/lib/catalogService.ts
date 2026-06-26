import type { CurrentUser } from './auth'
import {
  apiDocToCatalogItem,
  getApiDocByIdOrSlug,
  listPublishedApiDocs,
  type ApiDocRecord,
} from './apiDocsStore'
import { parseSpecMeta } from './spec/specMeta'
import type { SpecMeta } from './spec/types'
// Phase 6.2 cutover (2026-06-16): catalog migrado de Drupal HTTP para data
// module local @/lib/content/apidocs. drupalJsonApiGet ainda existe em
// `./drupal.ts` mas catalog não usa mais — Phase 6.3 cleanup deletará.
import type { JsonApiResource } from './drupal'
import { loadSelfServiceProductIds } from './productsService'
import {
  loadPartnerAccessConfig,
  resolveForUser,
  toPublicPayload,
  type PublicAccessPayload,
  type ResolvedAccess,
} from './partnerAccess'

// Port simplificado de `ReactPortalController::catalog/catalogItem/catalogItemBySlug`.
//
// Wave 6.1 refactor (resposta direta ao feedback do owner — "dar um jeito de
// adaptar o Drupal filter strategy utilizando apontamento de memória para
// ser mais rápido"):
//
// 1. `drupalJsonApiGet` agora cacheia em LRU 256 × 60s (vide drupal.ts).
// 2. `loadCatalogNodes()` fetcha 1× a lista completa de apidocs.
// 3. `getCatalogIndex()` constrói **dois Maps** (slug→item, nid→item) que
//    apontam pra OS MESMOS objetos `CatalogItem` (referência V8 = "ponteiro"
//    do TS/Node — sem cópia). O(1) lookup posterior.
// 4. Drupal histórico de bugs em `filter[path.alias]` (vide drupal.org/project/jsonapi/issues/2962199)
//    fica irrelevante — fazemos match em memória.
//
// Wave 6.1 fix HIGH-SECURITY-01: `getCatalogItem*` agora checa partner access.
// Antes Wave 6: qualquer user autenticado via nid/slug acessava qualquer item.

export type CatalogItem = {
  id: string
  slug: string
  title: string
  summary: string
  apiProducts: string[]
  categories: string[]
  updatedAt: string
  /** Caminho canônico do item no portal (`/<slug>`). */
  alias: string
  /** Endpoint do documento OpenAPI cru quando há spec, senão `null`. */
  specUrl: string | null
  /** URL da imagem ilustrativa quando definida, senão `null`. */
  imageUrl: string | null
}

export type CatalogResponse = {
  items: CatalogItem[]
  accessPolicy: PublicAccessPayload
}

/**
 * Detalhe de um item do catálogo: a forma enxuta (`CatalogItem`) acrescida do
 * corpo HTML e de todo o metadado da especificação (`spec_meta`). `openapi` e
 * `version` são anuláveis — vazios viram `null`. Mantém `apiProducts: string[]`
 * da listagem; os produtos declarados na spec ficam em `apigeeProducts`.
 */
export type CatalogItemDetail =
  & CatalogItem
  & Omit<SpecMeta, 'openapi' | 'version'>
  & {
    bodyHtml: string
    version: string | null
    openapi: string | null
  }

type ApidocAttributes = {
  drupal_internal__nid?: number
  title?: string
  path?: { alias?: string }
  body?: { value?: string; summary?: string }
  changed?: string
  field_apidoc_spec_md5?: string
}

function slugFromResource(res: JsonApiResource<ApidocAttributes>): string {
  const alias = res.attributes.path?.alias ?? ''
  if (alias) {
    return alias
      .replace(/^\/+/, '')
      .replace(/[^a-zA-Z0-9._/-]+/g, '-')
      .toLowerCase()
  }
  const title = res.attributes.title ?? ''
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function stripTags(html: string): string {
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function deriveSummary(attrs: ApidocAttributes): string {
  if (attrs.body?.summary) return attrs.body.summary
  if (attrs.body?.value) return stripTags(attrs.body.value).slice(0, 300)
  return ''
}

function relationshipIds(
  res: JsonApiResource<ApidocAttributes>,
  relName: string,
): string[] {
  const rel = res.relationships?.[relName]?.data
  if (!rel) return []
  if (Array.isArray(rel)) return rel.map((r) => r.id)
  return [rel.id]
}

export function mapApidocNode(
  res: JsonApiResource<ApidocAttributes>,
): CatalogItem {
  const slug = slugFromResource(res)
  return {
    id: res.id,
    slug,
    title: res.attributes.title ?? '',
    summary: deriveSummary(res.attributes),
    apiProducts: relationshipIds(res, 'field_api_product'),
    categories: relationshipIds(res, 'field_categories'),
    updatedAt: res.attributes.changed ?? '',
    alias: `/${slug}`,
    specUrl: null,
    imageUrl: null,
  }
}

/** Caminho do endpoint que serve o documento OpenAPI cru do item. */
export function specUrlForDoc(doc: ApiDocRecord): string | null {
  return doc.hasSpec ? `/api/portal/catalog/${doc.id}/spec` : null
}

/** Mapeia um registro do store para o item enxuto do catálogo. */
export function toCatalogItem(doc: ApiDocRecord): CatalogItem {
  const base = apiDocToCatalogItem(doc)
  return {
    ...base,
    // Deriva o resumo do corpo quando não há summary explícito (sem truncar).
    summary: base.summary.trim() !== '' ? base.summary : stripTags(doc.body),
    alias: `/${doc.slug}`,
    specUrl: specUrlForDoc(doc),
    imageUrl: doc.imageUrl,
  }
}

// ---- Memory index strategy ----

export type CatalogIndex = {
  /** Lista completa em ordem de Drupal (ordering preservada). */
  all: CatalogItem[]
  /** O(1) lookup por slug — referência ao item em `all`. */
  bySlug: Map<string, CatalogItem>
  /** O(1) lookup por nid — referência ao item em `all`. Inclui nid via path.alias + drupal_internal__nid. */
  byNid: Map<string, CatalogItem>
}

/**
 * Phase 6.2 cutover (2026-06-16): catalog migrado de Drupal HTTP para data
 * module local `@/lib/content/apidocs`. Sem chamadas HTTP — instantâneo +
 * cacheado pelo bundler. Conteúdo editável em content/apis/*.mdx; regenera
 * via `node scripts/generate-apidocs-ts.cjs`.
 *
 * Slug e nid mapeiam para a **mesma referência** do item — V8 não duplica.
 */
export async function loadCatalogIndex(): Promise<CatalogIndex> {
  const docs = await listPublishedApiDocs()
  const all: CatalogItem[] = []
  const bySlug = new Map<string, CatalogItem>()
  const byNid = new Map<string, CatalogItem>()

  // Catalog público mostra APENAS isPublished=true. Admin (adminService)
  // tem visão completa incluindo rascunhos via getAdminCatalogList().
  for (const doc of docs) {
    const item = toCatalogItem(doc)
    all.push(item)
    if (item.slug) bySlug.set(item.slug, item)
    byNid.set(doc.id, item)
  }

  return { all, bySlug, byNid }
}

// ---- Permission helper (Wave 6.1 HIGH-SECURITY-01) ----

/**
 * Implementa o `userCanAccessCatalogNode` do PHP (`ReactPortalController.php`
 * linhas 1079-1094). Admin/bypass libera. Caso contrário libera se:
 *  - slug do item está em `allowedApiSlugs`, OU
 *  - algum apiProduct do item bate com `allowedProducts`.
 */
function userCanAccessCatalogItem(item: CatalogItem, access: ResolvedAccess): boolean {
  if (access.bypass || !access.enabled) return true
  if (access.allowedApiSlugs.includes(item.slug)) return true
  return item.apiProducts.some((p) => access.allowedProducts.includes(p))
}

async function resolveAccessForUser(
  user: CurrentUser,
  availableSlugs: string[],
): Promise<ResolvedAccess> {
  const config = loadPartnerAccessConfig()
  const availableProductIds = await loadSelfServiceProductIds()
  return resolveForUser(user, config, availableProductIds, availableSlugs)
}

// ---- Public service ----

export async function listCatalog(user: CurrentUser): Promise<CatalogResponse> {
  const index = await loadCatalogIndex()
  const availableSlugs = index.all.map((m) => m.slug)
  const access = await resolveAccessForUser(user, availableSlugs)

  const items = access.bypass || !access.enabled
    ? index.all
    : index.all.filter((item) => userCanAccessCatalogItem(item, access))

  return {
    items,
    accessPolicy: toPublicPayload(access),
  }
}

/**
 * Detalhe por Drupal internal nid. Wave 6.1 — agora checa partner access.
 * Retorna `null` se item não existe OU se user não tem acesso (parity com
 * PHP que retorna 403 mas BFF prefere 404 pra não vazar existência).
 */
export async function getCatalogItemById(
  user: CurrentUser,
  nid: string,
): Promise<CatalogItem | null> {
  const index = await loadCatalogIndex()
  const item = index.byNid.get(nid)
  if (!item) return null
  const access = await resolveAccessForUser(user, index.all.map((i) => i.slug))
  if (!userCanAccessCatalogItem(item, access)) return null
  return item
}

/**
 * Detalhe por slug. Wave 6.1 — agora checa partner access E usa O(1) index
 * Map em vez de array.find(). Estratégia "filter em memória via Map" evita
 * o Drupal `filter[path.alias]` que tem bug histórico (TemporaryQueryGuard).
 */
export async function getCatalogItemBySlug(
  user: CurrentUser,
  slug: string,
): Promise<CatalogItem | null> {
  const normalized = slug.toLowerCase()
  const index = await loadCatalogIndex()
  const item = index.bySlug.get(normalized)
  if (!item) return null
  const access = await resolveAccessForUser(user, index.all.map((i) => i.slug))
  if (!userCanAccessCatalogItem(item, access)) return null
  return item
}

/**
 * Detalhe completo por id (nid) OU slug — resolve o registro publicado, aplica
 * o partner access e anexa `bodyHtml` + `spec_meta` derivado da especificação.
 * Retorna `null` quando o item não existe, não está publicado ou o usuário não
 * tem acesso (mesma política de não vazar existência das demais leituras).
 */
/**
 * Resolve o registro publicado por id/slug aplicando o partner access. Retorna
 * `null` quando não existe, não está publicado ou o usuário não tem acesso —
 * choke point único para detalhe e spec (sem vazar existência).
 */
async function resolveAccessibleDoc(
  user: CurrentUser,
  idOrSlug: string,
): Promise<ApiDocRecord | null> {
  const doc = await getApiDocByIdOrSlug(idOrSlug, idOrSlug.toLowerCase())
  if (!doc || !doc.isPublished) return null
  const base = toCatalogItem(doc)
  // O acesso é decidido por-item: userCanAccessCatalogItem só consulta o próprio
  // slug do item + seus produtos. base.slug já é um slug publicado (doc.isPublished
  // checado acima), então passar [base.slug] produz a MESMA decisão sem recarregar
  // o índice inteiro — evitando reler listApiDocsForAdmin uma 2ª vez no mesmo
  // request (#39 — getApiDocByIdOrSlug + loadCatalogIndex liam o dataset 2x).
  const access = await resolveAccessForUser(user, [base.slug])
  if (!userCanAccessCatalogItem(base, access)) return null
  return doc
}

export async function getCatalogItemDetail(
  user: CurrentUser,
  idOrSlug: string,
): Promise<CatalogItemDetail | null> {
  const doc = await resolveAccessibleDoc(user, idOrSlug)
  if (!doc) return null

  const base = toCatalogItem(doc)
  const specMeta = parseSpecMeta(doc.openapiSpec)
  const { openapi, version, ...specRest } = specMeta

  return {
    ...base,
    ...specRest,
    bodyHtml: doc.body,
    version: version || null,
    openapi: openapi || null,
  }
}

export type CatalogItemSpec = {
  spec: string
  contentType: 'application/json' | 'application/yaml'
}

/**
 * Documento OpenAPI cru do item (para `specUrl`). Mesma política de acesso do
 * detalhe; retorna `null` se sem acesso/sem spec.
 */
export async function getCatalogItemSpec(
  user: CurrentUser,
  idOrSlug: string,
): Promise<CatalogItemSpec | null> {
  const doc = await resolveAccessibleDoc(user, idOrSlug)
  if (!doc || !doc.openapiSpec) return null
  const head = doc.openapiSpec.trimStart()
  const contentType = head.startsWith('{') || head.startsWith('[')
    ? 'application/json'
    : 'application/yaml'
  return { spec: doc.openapiSpec, contentType }
}
