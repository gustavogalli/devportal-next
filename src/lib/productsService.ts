import { listApiProducts, type ApigeeApiProduct } from './apigee'
import type { CurrentUser } from './auth'
import {
  loadPartnerAccessConfig,
  resolveForUser,
  toPublicPayload,
  type PublicAccessPayload,
} from './partnerAccess'

// productsService — port do PHP `ReactPortalController::products` (linha 801)
// + `loadSelfServiceApiProducts` (2785) + `mapApiProduct` (2813).
//
// Phase 2 Wave 1 entregou: mapping + filter self-service + bypass:true stub.
// Phase 2 Wave 2 agora: usa `partnerAccess.resolveForUser` para filtrar de
// verdade por domínio/role do usuário. Sem mais bypass: true automático.

export const SELF_SERVICE_PRODUCT_ACCESS = 'public' as const

export type Product = {
  id: string
  label: string
  description: string
  approvalType: string
  access: string
  environment: string
  status: string
  owner: string
  updatedAt: string
  linkedApis: string[]
  policies: string[]
  quotas: string[]
}

export type ProductsResponse = {
  items: Product[]
  accessPolicy: PublicAccessPayload
}

/**
 * Lista os IDs dos products self-service (atributo `access === 'public'`) sem
 * passar pelo mapping completo. Útil para os endpoints que só precisam saber
 * "que products existem" para passar ao resolver de partnerAccess —
 * `profileService.getProfile`, `catalogService.listCatalog`, etc.
 *
 * Antes da Wave 5.2 morava em `profileService.ts` — acoplamento errado
 * (profile não é dono do conceito; products é).
 */
export async function loadSelfServiceProductIds(): Promise<string[]> {
  // Graceful degradation: se Apigee Management API retornar 403 (SA sem
  // `apigee.apiproducts.list` na org HML), tratamos como "nenhum product
  // self-service" em vez de propagar 502. partnerAccess + catalog ainda
  // funcionam (apenas slugs locais), só products acabam vazios.
  try {
    const response = await listApiProducts({ expand: true, count: 200 })
    const products = response.apiProduct ?? []
    return products
      .filter((p) =>
        (p.attributes ?? []).some(
          (a) => a.name === 'access' && a.value === SELF_SERVICE_PRODUCT_ACCESS,
        ),
      )
      .map((p) => p.name)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn('[productsService.loadSelfServiceProductIds] Apigee indisponível, fallback vazio:', message)
    return []
  }
}

/**
 * Lista os IDs de TODOS os products da org (sem o filtro self-service). Usado
 * para checar a existência de products de infraestrutura (ex.: os support
 * products de credencial), que não são self-service mas precisam existir antes
 * de serem vinculados a uma credencial. Compartilha o cache de `listApiProducts`
 * com `loadSelfServiceProductIds` (mesma chamada) — sem custo extra de rede.
 */
export async function loadAllProductIds(): Promise<string[]> {
  try {
    const response = await listApiProducts({ expand: true, count: 200 })
    return (response.apiProduct ?? [])
      .map((p) => p.name)
      .filter((name) => name !== '')
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn('[productsService.loadAllProductIds] Apigee indisponível, fallback vazio:', message)
    return []
  }
}

function defaultEnvironmentLabel(): string {
  const env = (process.env.APIGEE_ENV ?? '').trim().toLowerCase()
  if (env === 'hml' || env === 'homolog') return 'HML'
  return 'UNKNOWN'
}

function attributesAsMap(p: ApigeeApiProduct): Record<string, string> {
  const out: Record<string, string> = {}
  for (const attr of p.attributes ?? []) {
    if (attr.name) out[attr.name] = attr.value ?? ''
  }
  return out
}

function csvList(value: string | undefined): string[] {
  if (!value) return []
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
}

function formatLastModified(p: ApigeeApiProduct, attrs: Record<string, string>): string {
  if (attrs.updatedAt) return attrs.updatedAt
  if (!p.lastModifiedAt) return ''
  const ms = Number(p.lastModifiedAt)
  if (!Number.isFinite(ms)) return ''
  return new Date(ms).toISOString()
}

function quotasFromShape(p: ApigeeApiProduct, attrs: Record<string, string>): string[] {
  const fromCsv = csvList(attrs.quotas)
  if (fromCsv.length > 0) return fromCsv
  if (p.quota && p.quotaInterval && p.quotaTimeUnit) {
    return [`${p.quota}/${p.quotaInterval}${p.quotaTimeUnit}`]
  }
  return []
}

export function mapApiProduct(p: ApigeeApiProduct): Product {
  const attrs = attributesAsMap(p)
  const fromApis = csvList(attrs.apis)
  const linkedApis = fromApis.length > 0 ? fromApis : p.proxies ?? []
  return {
    id: p.name,
    label: p.displayName || p.name,
    description: p.description ?? '',
    approvalType: p.approvalType ?? '',
    access: attrs.access || 'unclassified',
    environment: attrs.environment || p.environments?.[0] || defaultEnvironmentLabel(),
    status: attrs.status || 'published',
    owner: attrs.owner || 'Portal DASA',
    updatedAt: formatLastModified(p, attrs),
    linkedApis,
    policies: csvList(attrs.policies),
    quotas: quotasFromShape(p, attrs),
  }
}

export function isSelfServiceProduct(product: Product): boolean {
  return product.access === SELF_SERVICE_PRODUCT_ACCESS
}

/**
 * Lista products self-service filtrados por partnerAccess do usuário.
 *
 * Phase 2 Wave 2 — `accessPolicy.bypass:true` agora só quando usuário é
 * `administrator` OR config.access.enabled = false OR fallbackMode = public.
 */
export async function listSelfServiceProducts(
  user: CurrentUser,
  /** Slugs do catálogo Drupal — Wave 4 vai preencher; Wave 1-3 passa []. */
  availableApiSlugs: string[] = [],
): Promise<ProductsResponse> {
  const apigeeResponse = await listApiProducts({ expand: true, count: 200 })
  const raw = apigeeResponse.apiProduct ?? []
  const mapped = raw.map(mapApiProduct)
  const selfService = mapped.filter(isSelfServiceProduct)

  const config = loadPartnerAccessConfig()
  const access = resolveForUser(
    user,
    config,
    selfService.map((p) => p.id),
    availableApiSlugs,
  )

  const allowedSet = new Set(access.allowedProducts)
  const items = selfService.filter((p) => allowedSet.has(p.id))

  return {
    items,
    accessPolicy: toPublicPayload(access),
  }
}
