import { z } from 'zod'
import { listApiProducts } from './apigee'
import { AppsServiceError } from './appsService'
import {
  loadCatalogIndex,
  toCatalogItem,
  type CatalogItem,
} from './catalogService'
import {
  createApiDocForAdmin,
  getApiDocForAdmin,
  listApiDocsForAdmin,
  updateApiDocForAdmin,
  type ApiDocRecord,
} from './apiDocsStore'
import { parseSpecMeta } from './spec/specMeta'
import type { QualityGate, SpecMeta } from './spec/types'
import {
  hydratePartnerAccessFromStore,
  loadPartnerAccessConfig,
  partnerAccessDurabilityIsCloudSql,
  resolveForUser,
  savePartnerAccessConfigDurable,
  type PartnerAccessConfig,
} from './partnerAccess'
import { usersStore } from './usersStore'
import { listContentForAdmin } from './content/store'
import type { User } from './userStoreTypes'
import {
  getPlatformAuditStore,
  type ActiveAlert,
  type CredentialSnapshot,
  type VersionDiff,
} from './platformAudit/store'
import {
  isSelfServiceProduct,
  mapApiProduct,
  SELF_SERVICE_PRODUCT_ACCESS,
  type Product,
} from './productsService'

// Phase 2 Wave 9 — Admin reads (TDD).
//
// Port simplificado de `ReactPortalController::adminOverview` (PHP 132),
// `adminCatalog` (159), `adminCatalogItem` (168) e `adminPartnerAccess` (189).
//
// **Difere do PHP em:**
// - Drupal `contentTotal` / `usersTotal` / `enabledModules` / `pendingApprovals`
//   exigem APIs Drupal-only (drupal_internal entity queries; moduleHandler;
//   user.data store). Esta Wave **retorna `null`** nessas chaves e abre
//   issues Q-ADMIN-* em open-questions. Wave futura: Drupal custom endpoint.

// --- AD8 — partner-access ---

export type PendingApproval = {
  uid: string
  email: string
  username: string | null
  createdAt: string
  domain: string
  partnerLabel: string
  group: string
  approverEmail: string
}

export type AdminPartnerAccessResponse = {
  config: PartnerAccessConfig
  pendingApprovals: PendingApproval[]
  pendingApprovalsNote: string
}

/**
 * Matriz de acesso de parceiros + cadastros aguardando aprovação.
 *
 * As aprovações pendentes vêm de `usersStore.listPendingApproval` (contas em
 * estado pending). Para cada conta, resolve o parceiro (domínio/grupo/label/
 * aprovador) a partir da matriz — produtos/slugs disponíveis não importam aqui
 * (a resolução do rótulo do parceiro depende só do domínio do e-mail).
 */
export async function getAdminPartnerAccess(): Promise<AdminPartnerAccessResponse> {
  // Reflete a config persistida (Cloud SQL) mesmo após restart — best-effort.
  await hydratePartnerAccessFromStore().catch((err) => {
    const message = err instanceof Error ? err.message : String(err)
    console.warn('[adminService.getAdminPartnerAccess] hidratação durável falhou (fallback env):', message)
    return null
  })
  const config = loadPartnerAccessConfig()
  const pending = await usersStore.listPendingApproval(200)
  const pendingApprovals: PendingApproval[] = pending.map((user) => {
    const resolved = resolveForUser(
      { id: user.id, email: user.email, roles: user.roles },
      config,
      [],
      [],
    )
    return {
      uid: user.id,
      email: user.email,
      username: user.username ?? null,
      createdAt: user.createdAt.toISOString(),
      domain: resolved.domain,
      partnerLabel: resolved.partnerLabel,
      group: resolved.group,
      approverEmail: resolved.approverEmail,
    }
  })
  return {
    config,
    pendingApprovals,
    pendingApprovalsNote:
      pendingApprovals.length === 0
        ? 'Sem aprovações pendentes. No parallel-run as contas Drupal estão ativas; o estado pending passa a existir após o cutover do registro Node.'
        : `${pendingApprovals.length} cadastro(s) aguardando aprovação.`,
  }
}

// --- AD9 (Wave 10) — save partner-access ---

export type SavePartnerAccessResponse = {
  message: string
  config: PartnerAccessConfig
  durability: 'cloud_sql' | 'in_memory_only'
}

// Detecta o wrapper `{config:...}` diretamente (sem schema permissivo). Persiste
// de forma DURÁVEL: Cloud SQL quando DATABASE_URL presente, senão in-memory.
export async function saveAdminPartnerAccessAction(
  rawBody: unknown,
  actorId: string,
): Promise<SavePartnerAccessResponse> {
  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    throw new AppsServiceError('Body do save invalido.', 400)
  }
  const candidate =
    'config' in rawBody
      ? (rawBody as { config: unknown }).config
      : rawBody

  try {
    const saved = await savePartnerAccessConfigDurable(candidate, actorId)
    const durable = partnerAccessDurabilityIsCloudSql()
    return {
      message: durable
        ? 'Matriz dominio/grupo salva no Cloud SQL.'
        : 'Matriz dominio/grupo salva em memoria (Cloud SQL indisponivel neste ambiente).',
      config: saved,
      durability: durable ? 'cloud_sql' : 'in_memory_only',
    }
  } catch (err) {
    // W10 review MED-04 fix: usar Zod `flatten()` ao invés de `.message`
    // (que ECHOa input literal — risco CWE-209 info disclosure).
    const details: Record<string, string> = {}
    if (err instanceof z.ZodError) {
      // Zod 4: usar `issues` (estrutura raw, sem echo de input literal).
      // Cada issue: { path, message, code }. Path[0] é nome do field.
      for (const issue of err.issues) {
        const field =
          issue.path.length > 0 ? String(issue.path[0]) : '_form'
        const prev = details[field]
        const next = issue.message.slice(0, 200)
        details[field] = prev ? `${prev}; ${next}`.slice(0, 200) : next
      }
    }
    throw new AppsServiceError(
      'Validacao Zod do partner-access falhou.',
      422,
      details,
      err,
    )
  }
}

// --- Inventário de pessoas (developers cadastrados) ---

/**
 * Linha segura do inventário de pessoas para a tela de admin. É um allowlist
 * explícito sobre o registro de usuário — o hash de senha (e qualquer outro
 * segredo de credencial) **nunca** entra neste shape.
 */
export type AdminUserRow = {
  uid: number | null
  id: string
  username: string | null
  email: string
  displayName: string
  firstName: string | null
  lastName: string | null
  roles: string[]
  status: 'pending' | 'active' | 'blocked'
  emailVerified: boolean
  createdAt: string
  updatedAt: string
}

export type AdminUsersResponse = {
  users: AdminUserRow[]
  total: number
  note: string
}

// Teto de leitura do inventário (uid>0, ordem por uid). Read-only.
const ADMIN_USERS_LIMIT = 500

/** Nome de exibição: nome completo → nome de usuário → parte local do e-mail. */
function deriveDisplayName(user: User): string {
  const fullName = [user.firstName, user.lastName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(' ')
  if (fullName.length > 0) return fullName
  const username = (user.username ?? '').trim()
  if (username.length > 0) return username
  const localPart = (user.email.split('@')[0] ?? '').trim()
  return localPart.length > 0 ? localPart : user.email
}

/** Mapeia o registro de usuário para a linha do admin — sem vazar `passwordHash`. */
function toAdminUserRow(user: User): AdminUserRow {
  return {
    uid: typeof user.uid === 'number' ? user.uid : null,
    id: user.id,
    username: user.username ?? null,
    email: user.email,
    displayName: deriveDisplayName(user),
    firstName: user.firstName,
    lastName: user.lastName,
    roles: user.roles,
    status: user.status,
    emailVerified: user.emailVerified !== null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  }
}

/**
 * Inventário de pessoas para a tela `/admin/users`. Leitura do store de
 * usuários (uid>0, ordenado por uid) projetada num shape seguro de exibição.
 */
export async function getAdminUsers(): Promise<AdminUsersResponse> {
  const users = (await usersStore.listAll(ADMIN_USERS_LIMIT)).map(toAdminUserRow)
  return {
    users,
    total: users.length,
    note:
      users.length === 0
        ? 'Nenhum desenvolvedor cadastrado encontrado.'
        : `${users.length} desenvolvedor(es) no inventário.`,
  }
}

// --- AD2 / AD4 — admin catalog (superset com isPublished + spec_warnings simplificado) ---

export type AdminCatalogItem = CatalogItem & {
  isPublished: boolean | null
  hasSpec: boolean
  version?: number
  source?: ApiDocRecord['source']
  quality?: ApiDocRecord['quality']
  createdAt: string
  changedAt: string
  bodyText: string
  operationsCount: number
  specWarnings: string[]
  qualityGate: QualityGate
}

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
}

function decodeCodePoint(value: number): string {
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff ? String.fromCodePoint(value) : ''
}

/** Converte o HTML do corpo em texto puro (sem tags, entidades decodificadas). */
function htmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/p>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (match) => ENTITY_MAP[match] ?? match)
    .replace(/&#(\d+);/g, (_match, dec: string) => decodeCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => decodeCodePoint(Number.parseInt(hex, 16)))
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

/** Avisos de governança da spec, equivalentes ao mapeamento admin do catálogo. */
function buildSpecWarnings(doc: ApiDocRecord, specMeta: SpecMeta): string[] {
  const warnings: string[] = []
  const hasSpecText = doc.openapiSpec !== null && doc.openapiSpec.trim() !== ''
  if (!hasSpecText) {
    warnings.push('API Doc sem OpenAPI/Swagger anexado.')
  } else if (specMeta.servers.length === 0) {
    warnings.push('Spec sem servers; o sandbox do portal nao tera servidor selecionavel.')
  } else if (specMeta.servers.some((server) => /dev|prd|prod/i.test(server.url))) {
    warnings.push('Spec contem referencia DEV/PRD em ambiente HML.')
  }
  if (hasSpecText && specMeta.apigeeProducts.length === 0) {
    warnings.push(
      'Spec sem x-apigee-products; a API publica aparece no catalogo, mas fica sem vinculo auditavel com API Product.',
    )
  }
  return warnings
}

/** Quality gate de publicação de um registro (CAT-QGATE-FOR-NODE). */
export function qualityGateForNode(doc: ApiDocRecord): QualityGate {
  return parseSpecMeta(doc.openapiSpec).qualityGate
}

/** Mapeia um registro para o item do admin (superset do item público + metadados de gestão). */
function toAdminCatalogItem(doc: ApiDocRecord): AdminCatalogItem {
  const specMeta = parseSpecMeta(doc.openapiSpec)
  return {
    ...toCatalogItem(doc),
    isPublished: doc.isPublished,
    hasSpec: doc.hasSpec,
    version: doc.version,
    source: doc.source,
    quality: doc.quality,
    createdAt: doc.createdAt,
    changedAt: doc.updatedAt,
    bodyText: htmlToPlainText(doc.body),
    operationsCount: specMeta.operations.length,
    specWarnings: buildSpecWarnings(doc, specMeta),
    qualityGate: specMeta.qualityGate,
  }
}

export type CoverageMetric = {
  totalProducts: number
  coveredProducts: number
  uncoveredProducts: string[]
  coverageRatio: number
}

/**
 * Cobertura do catálogo sobre os API Products (CAT-COVERAGE): quantos produtos
 * Apigee aparecem vinculados a pelo menos um item do catálogo.
 */
export function catalogCoverage(catalog: AdminCatalogItem[], products: Product[]): CoverageMetric {
  const allIds = new Set(products.map((product) => product.id))
  const covered = new Set<string>()
  for (const item of catalog) {
    for (const productId of item.apiProducts) {
      if (allIds.has(productId)) covered.add(productId)
    }
  }
  const uncoveredProducts = [...allIds].filter((id) => !covered.has(id))
  return {
    totalProducts: allIds.size,
    coveredProducts: covered.size,
    uncoveredProducts,
    coverageRatio: allIds.size > 0 ? covered.size / allIds.size : 0,
  }
}

/**
 * Phase 6.2 cutover (2026-06-16): admin catalog migrado para o data module
 * local. Admin vê TODOS (publicados + rascunhos); o catálogo público filtra
 * apenas isPublished=true.
 */
// --- Mapa de seções / content types / módulos (inventário declarativo) ---

export type PortalSectionCategory = 'portal' | 'auth' | 'admin' | 'backend'

export type PortalSection = {
  id: string
  category: PortalSectionCategory
  title: string
  description: string
  path: string
  weight: number
}

/**
 * Inventário declarativo das áreas funcionais do portal Node/Next.js, agrupadas
 * por categoria. Substitui a árvore de menu dinâmica por um mapa estático das
 * seções reais (telas + superfície BFF) — sem query a banco nem permissões.
 */
export function adminSections(): PortalSection[] {
  return [
    // Portal — área do desenvolvedor/parceiro.
    { id: 'catalog', category: 'portal', title: 'Catálogo de APIs', description: 'Listagem e detalhe das APIs publicadas, com spec OpenAPI.', path: '/apis', weight: 0 },
    { id: 'products', category: 'portal', title: 'Produtos de API', description: 'Produtos Apigee visíveis ao desenvolvedor e política de acesso.', path: '/products', weight: 1 },
    { id: 'sandbox', category: 'portal', title: 'Sandbox (try-it)', description: 'Execução de requisições contra os servidores da spec, com guarda SSRF.', path: '/apis', weight: 2 },
    { id: 'apps', category: 'portal', title: 'Apps & Credenciais', description: 'Apps self-service do desenvolvedor e ciclo de vida de credenciais.', path: '/apps', weight: 3 },
    { id: 'dashboard', category: 'portal', title: 'Painel do desenvolvedor', description: 'Resumo de apps, produtos e acesso de parceiro.', path: '/dashboard', weight: 4 },
    { id: 'profile', category: 'portal', title: 'Perfil', description: 'Dados de identidade do usuário autenticado.', path: '/profile', weight: 5 },
    // Auth — autenticação e sessão.
    { id: 'signin', category: 'auth', title: 'Login', description: 'Login por email ou usuário com gate de status e flood control.', path: '/signin', weight: 6 },
    { id: 'signup', category: 'auth', title: 'Cadastro', description: 'Cadastro de conta (gate de modo de registro / aprovação de parceiro).', path: '/signup', weight: 7 },
    { id: 'password-reset', category: 'auth', title: 'Recuperação de senha', description: 'Solicitação de reset com defesa anti-enumeração e flood control.', path: '/forgot-password', weight: 8 },
    { id: 'session', category: 'auth', title: 'Sessão', description: 'Estado de sessão público (authenticated/user) consumido pela UI.', path: '/api/react-auth/session', weight: 9 },
    { id: 'logout', category: 'auth', title: 'Logout', description: 'Encerramento de sessão com guarda CSRF same-origin.', path: '/api/react-auth/logout', weight: 10 },
    // Admin — gestão.
    { id: 'admin-overview', category: 'admin', title: 'Visão geral admin', description: 'Métricas agregadas, cobertura do catálogo e seções do portal.', path: '/admin', weight: 11 },
    { id: 'admin-catalog', category: 'admin', title: 'Gestão do catálogo', description: 'Criar/atualizar API Docs com quality gate bloqueante na publicação.', path: '/admin/catalog', weight: 12 },
    { id: 'admin-partner-access', category: 'admin', title: 'Acesso de parceiros', description: 'Matriz domínio/grupo e aprovações pendentes.', path: '/admin/partner-access', weight: 13 },
    { id: 'admin-users', category: 'admin', title: 'Pessoas', description: 'Inventário de desenvolvedores cadastrados (uid, papéis, status, verificação de e-mail).', path: '/admin/users', weight: 14 },
    { id: 'admin-platform-sync', category: 'admin', title: 'Platform Sync', description: 'Inventário, drift e quality gates do registry (read-only + discovery dry-run).', path: '/admin/platform-sync', weight: 15 },
    // Backend — superfície invisível.
    { id: 'bff-proxy', category: 'backend', title: 'Proxy BFF / CSRF', description: 'Mediação das rotas /api/portal/* com CSRF same-origin e XSRF.', path: '/api/portal', weight: 16 },
    { id: 'apigee-integration', category: 'backend', title: 'Integração Apigee (read-only)', description: 'Leitura de produtos/apps/credenciais via Apigee Management API.', path: '/api/portal', weight: 17 },
    { id: 'platform-audit', category: 'backend', title: 'Auditoria de plataforma', description: 'Reconciliação de auditoria (alertas/diffs/snapshots) e histórico de discovery.', path: '/admin/platform-sync', weight: 18 },
    { id: 'mailer', category: 'backend', title: 'E-mail transacional', description: 'Envio de e-mails do portal (SMTP em env, fora da UI de admin).', path: '/admin', weight: 19 },
  ]
}

export type ContentTypeInfo = {
  id: string
  label: string
}

/**
 * Inventário de content types. Recurso específico do Drupal (entidades node);
 * o portal Node mantém API Docs em tabela própria, sem o sistema de nodes.
 * Retorna [] — não há content types a inventariar (out-of-scope Node BFF).
 */
export function contentTypes(): ContentTypeInfo[] {
  return []
}

export type ModuleSummary = {
  source: 'node-bff'
  note: string
  capabilities: string[]
}

/**
 * Resumo de "módulos habilitados". "Módulo" é abstração do Drupal; o BFF Node
 * não instala/desinstala módulos. Expõe as capacidades Node ativas como
 * equivalente declarativo (sem gestão em runtime).
 */
export function enabledModuleSummary(): ModuleSummary {
  return {
    source: 'node-bff',
    note: 'Gestão de módulos é específica do Drupal; o BFF Node expõe capacidades fixas, não instaláveis.',
    capabilities: [
      'auth-nextauth',
      'bff-proxy-csrf',
      'apigee-integration',
      'catalog-store',
      'sandbox-tryit',
      'partner-access',
      'platform-audit',
    ],
  }
}

export async function getAdminCatalogList(): Promise<{ items: AdminCatalogItem[] }> {
  const items = (await listApiDocsForAdmin()).map(toAdminCatalogItem)
  return { items }
}

export async function getAdminCatalogItem(
  nid: string,
): Promise<AdminCatalogItem | null> {
  const doc = await getApiDocForAdmin(nid)
  return doc ? toAdminCatalogItem(doc) : null
}

export async function createAdminCatalogItem(
  rawBody: unknown,
  actorId: string,
): Promise<AdminCatalogItem> {
  return toAdminCatalogItem(await createApiDocForAdmin(rawBody, actorId))
}

export async function updateAdminCatalogItem(
  nid: string,
  rawBody: unknown,
  actorId: string,
): Promise<AdminCatalogItem> {
  return toAdminCatalogItem(await updateApiDocForAdmin(nid, rawBody, actorId))
}

// --- AD1 — overview ---

export type AdminOverviewMetrics = {
  apiDocsTotal: number
  productsTotal: number
  publicProductsTotal: number
  // Conteúdo Node-owned (store content_items); null se o store estiver indisponível.
  contentTotal: number | null
  // Drupal-only ainda não portável sem endpoint custom:
  usersTotal: null
}

export type AdminOverviewResponse = {
  metrics: AdminOverviewMetrics
  products: Product[]
  catalog: AdminCatalogItem[]
  coverage: CoverageMetric
  partnerAccess: PartnerAccessConfig
  partnerAccessNote: string
  sections: PortalSection[]
  contentTypes: ContentTypeInfo[]
  enabledModules: ModuleSummary
}

export type PlatformSyncFinding = {
  type: string
  severity: 'high' | 'medium' | 'low'
  subject: string
  message: string
}

export type PlatformSyncRegistryApi = {
  slug: string
  title: string
  products: string[]
  proxies: string[]
  published: boolean
  hasSpec: boolean
}

export type PlatformSyncResponse = {
  generatedAt: string
  sourceChain: ['apigee', 'next-bff', 'next-app']
  hub: 'next-bff'
  reactReflection: {
    mode: 'next_bff_readonly'
    adminRoute: '/admin/platform-sync'
    legacyRouteRetired: '/api/react-portal/admin/platform-sync'
    drupalRuntimeRequired: false
  }
  metrics: {
    apiProducts: number
    apiProxies: number
    openApiSpecs: number
    environments: number
    developers: number
    apps: number
    credentials: number
    versions: number
    driftFindings: number
    qualityGateFailures: number
    sandboxDestinations: number
    apigeeDiscoveryProducts: number
    apigeeDiscoveryProxies: number
    apigeeDiscoveryDeployments: number
  }
  inventory: {
    products: Product[]
    apiProxies: string[]
    environments: string[]
    developers: never[]
    apps: never[]
    credentials: never[]
    versions: never[]
  }
  registry: {
    apis: PlatformSyncRegistryApi[]
  }
  drift: {
    status: 'clean' | 'attention'
    summary: Record<'high' | 'medium' | 'low', number>
    findings: PlatformSyncFinding[]
  }
  qualityGates: {
    status: 'pass' | 'fail'
    blocking: number
    apis: Array<{
      slug: string
      title: string
      status: 'pass' | 'fail'
      score: number
      failedRequired: number
    }>
  }
  relationshipGraph: {
    nodes: Array<{ id: string; label: string; type: 'api' | 'product'; status: string }>
    edges: Array<{ source: string; target: string; type: 'api_product' }>
  }
  governance: {
    productsWithQuota: number
    productsWithPolicies: number
    oauthOrOidcApis: number
    deprecatedOperations: number
  }
  audit: {
    status: 'configured' | 'not_configured'
    activeAlerts: ActiveAlert[]
    versionDiffs: VersionDiff[]
    credentialSnapshots: CredentialSnapshot[]
  }
  apigeeDiscovery: {
    status: 'not_configured'
    products: never[]
    proxies: never[]
    deployments: never[]
    history: never[]
    message: string
  }
}

export type PlatformSyncDiscoveryInput = {
  dryRun?: boolean
}

export type PlatformSyncDiscoveryAction = {
  action:
    | 'review_product_documentation'
    | 'review_openapi_product_link'
    | 'review_openapi_quality'
  target: string
  severity: PlatformSyncFinding['severity']
  dryRun: true
  message: string
}

export type PlatformSyncBlockedMutation = {
  action: 'sync_drupal_state' | 'reconcile_apigee_registry' | 'persist_audit_snapshot'
  reason: string
}

export type PlatformSyncDiscoveryResponse = {
  generatedAt: string
  mode: 'dry_run'
  dryRun: true
  writable: false
  sourceChain: ['apigee', 'next-bff', 'next-app']
  legacyRouteRetired: '/api/react-portal/admin/platform-sync/discovery'
  summary: {
    apiProducts: number
    apiProxies: number
    openApiSpecs: number
    driftFindings: number
    plannedActions: number
  }
  plannedActions: PlatformSyncDiscoveryAction[]
  blockedMutations: PlatformSyncBlockedMutation[]
  warnings: string[]
}

// Sem parâmetro `user` por ora — admin overview é global (não filtrado por
// role além do gate). Wave futura pode aceitar user para decisões granulares.
export async function getAdminOverview(): Promise<AdminOverviewResponse> {
  // Apigee em paralelo com catalog local. Apigee falha (403 IAM) → degrade
  // graceful: products=[] e admin overview ainda mostra catalog.
  const [productsResp, catalogResult, contentTotal] = await Promise.all([
    listApiProducts({ expand: true, count: 200 }).catch((err) => {
      const message = err instanceof Error ? err.message : String(err)
      console.warn('[adminService.getAdminOverview] Apigee indisponível, fallback []:', message)
      return { apiProduct: [] as never[] }
    }),
    getAdminCatalogList(),
    // contentTotal agora é conteúdo Node-owned real (store content_items).
    // Fail-soft (sem schema/DB → null) para o overview seguir funcionando.
    listContentForAdmin()
      .then((items) => items.length)
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err)
        console.warn('[adminService.getAdminOverview] content store indisponível:', message)
        return null
      }),
  ])

  const products = (productsResp.apiProduct ?? []).map(mapApiProduct)
  const catalog = catalogResult.items

  return {
    metrics: {
      apiDocsTotal: catalog.length,
      productsTotal: products.length,
      publicProductsTotal: products.filter(isSelfServiceProduct).length,
      contentTotal,
      usersTotal: null,
    },
    products,
    catalog,
    coverage: catalogCoverage(catalog, products),
    partnerAccess: loadPartnerAccessConfig(),
    partnerAccessNote:
      'contentTotal reflete o conteúdo Node-owned; usersTotal é métrica Drupal-only; o portal Node expõe sections/contentTypes/enabledModules como inventário declarativo (Q-ADMIN-OVERVIEW-01).',
    sections: adminSections(),
    contentTypes: contentTypes(),
    enabledModules: enabledModuleSummary(),
  }
}

function summarizeDrift(findings: PlatformSyncFinding[]): Record<'high' | 'medium' | 'low', number> {
  const summary: Record<'high' | 'medium' | 'low', number> = {
    high: 0,
    medium: 0,
    low: 0,
  }
  for (const finding of findings) {
    summary[finding.severity] += 1
  }
  return summary
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.trim().length > 0))].sort((a, b) =>
    a.localeCompare(b),
  )
}

function buildPlatformRegistry(catalog: AdminCatalogItem[]): PlatformSyncRegistryApi[] {
  return catalog.map((api) => ({
    slug: api.slug,
    title: api.title,
    products: [...api.apiProducts],
    proxies: [],
    published: api.isPublished === true,
    hasSpec: api.hasSpec,
  }))
}

function buildPlatformDrift(
  registryApis: PlatformSyncRegistryApi[],
  products: Product[],
): PlatformSyncFinding[] {
  const findings: PlatformSyncFinding[] = []
  const documentedProducts = new Set(registryApis.flatMap((api) => api.products))

  for (const product of products) {
    if (!documentedProducts.has(product.id)) {
      findings.push({
        type: 'product_without_documentation',
        severity: 'high',
        subject: product.id,
        message:
          'API Product existe no Apigee, mas nao aparece em nenhum OpenAPI publicado no registry Next.',
      })
    }
  }

  for (const api of registryApis) {
    if (api.products.length === 0) {
      findings.push({
        type: 'openapi_without_product',
        severity: api.published ? 'high' : 'medium',
        subject: api.slug,
        message:
          'OpenAPI no registry Next nao declara vinculo com API Product Apigee.',
      })
    }
  }

  return findings
}

function buildRelationshipGraph(registryApis: PlatformSyncRegistryApi[], products: Product[]): PlatformSyncResponse['relationshipGraph'] {
  const productIds = new Set(products.map((product) => product.id))
  const nodes: PlatformSyncResponse['relationshipGraph']['nodes'] = [
    ...products.map((product) => ({
      id: `product:${product.id}`,
      label: product.label || product.id,
      type: 'product' as const,
      status: product.status,
    })),
    ...registryApis.map((api) => ({
      id: `api:${api.slug}`,
      label: api.title,
      type: 'api' as const,
      status: api.published ? 'published' : 'draft',
    })),
  ]

  const edges: PlatformSyncResponse['relationshipGraph']['edges'] = []
  for (const api of registryApis) {
    for (const product of api.products) {
      if (productIds.has(product)) {
        edges.push({
          source: `api:${api.slug}`,
          target: `product:${product}`,
          type: 'api_product',
        })
      }
    }
  }

  return { nodes, edges }
}

/**
 * Next-only Platform Sync read model.
 *
 * Substitui o antigo `/api/react-portal/admin/platform-sync` do Drupal/React
 * por um payload read-only no BFF. Discovery, audit reconcile e writes ficam
 * explicitamente fora deste corte para evitar mutacao Apigee/Drupal sem TDD.
 */
export async function getAdminPlatformSync(): Promise<PlatformSyncResponse> {
  const [productsResp, catalogResult, auditPayload] = await Promise.all([
    listApiProducts({ expand: true, count: 200 }).catch((err) => {
      const message = err instanceof Error ? err.message : String(err)
      console.warn('[adminService.getAdminPlatformSync] Apigee indisponível, fallback []:', message)
      return { apiProduct: [] as never[] }
    }),
    getAdminCatalogList(),
    // Estado de auditoria persistido (4 tabelas). Sem tabela/DB → vazio.
    getPlatformAuditStore()
      .readPayload()
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err)
        console.warn('[adminService.getAdminPlatformSync] auditoria indisponível, fallback vazio:', message)
        return {
          status: 'configured' as const,
          activeAlerts: [] as ActiveAlert[],
          versionDiffs: [] as VersionDiff[],
          credentialSnapshots: [] as CredentialSnapshot[],
          recentEvents: [],
        }
      }),
  ])

  const products = (productsResp.apiProduct ?? []).map(mapApiProduct)
  const registryApis = buildPlatformRegistry(catalogResult.items)
  const findings = buildPlatformDrift(registryApis, products)
  const apiProxies = uniqueStrings(products.flatMap((product) => product.linkedApis))
  const environments = uniqueStrings(products.map((product) => product.environment))
  const qualityApis = registryApis.map((api) => ({
    slug: api.slug,
    title: api.title,
    status: api.hasSpec ? ('pass' as const) : ('fail' as const),
    score: api.hasSpec ? 100 : 0,
    failedRequired: api.hasSpec ? 0 : 1,
  }))
  const qualityFailures = qualityApis.filter((api) => api.failedRequired > 0).length

  return {
    generatedAt: new Date().toISOString(),
    sourceChain: ['apigee', 'next-bff', 'next-app'],
    hub: 'next-bff',
    reactReflection: {
      mode: 'next_bff_readonly',
      adminRoute: '/admin/platform-sync',
      legacyRouteRetired: '/api/react-portal/admin/platform-sync',
      drupalRuntimeRequired: false,
    },
    metrics: {
      apiProducts: products.length,
      apiProxies: apiProxies.length,
      openApiSpecs: registryApis.filter((api) => api.hasSpec).length,
      environments: environments.length,
      developers: 0,
      apps: 0,
      credentials: 0,
      versions: 0,
      driftFindings: findings.length,
      qualityGateFailures: qualityFailures,
      sandboxDestinations: 0,
      apigeeDiscoveryProducts: 0,
      apigeeDiscoveryProxies: 0,
      apigeeDiscoveryDeployments: 0,
    },
    inventory: {
      products,
      apiProxies,
      environments,
      developers: [],
      apps: [],
      credentials: [],
      versions: [],
    },
    registry: { apis: registryApis },
    drift: {
      status: findings.length === 0 ? 'clean' : 'attention',
      summary: summarizeDrift(findings),
      findings,
    },
    qualityGates: {
      status: qualityFailures === 0 ? 'pass' : 'fail',
      blocking: qualityFailures,
      apis: qualityApis,
    },
    relationshipGraph: buildRelationshipGraph(registryApis, products),
    governance: {
      productsWithQuota: products.filter((product) => product.quotas.length > 0).length,
      productsWithPolicies: products.filter((product) => product.policies.length > 0).length,
      oauthOrOidcApis: registryApis.filter((api) => /oauth|oidc|token/i.test(`${api.slug} ${api.title}`)).length,
      deprecatedOperations: 0,
    },
    audit: {
      status:
        auditPayload.activeAlerts.length
          + auditPayload.versionDiffs.length
          + auditPayload.credentialSnapshots.length
          > 0
          ? 'configured'
          : 'not_configured',
      activeAlerts: auditPayload.activeAlerts,
      versionDiffs: auditPayload.versionDiffs,
      credentialSnapshots: auditPayload.credentialSnapshots,
    },
    apigeeDiscovery: {
      status: 'not_configured',
      products: [],
      proxies: [],
      deployments: [],
      history: [],
      message:
        'Discovery/reconcile mutáveis do Drupal foram aposentados neste corte; implementar jobs Node em etapa TDD separada.',
    },
  }
}

function mapFindingToPlannedAction(
  finding: PlatformSyncFinding,
): PlatformSyncDiscoveryAction {
  if (finding.type === 'product_without_documentation') {
    return {
      action: 'review_product_documentation',
      target: finding.subject,
      severity: finding.severity,
      dryRun: true,
      message: finding.message,
    }
  }
  if (finding.type === 'openapi_without_product') {
    return {
      action: 'review_openapi_product_link',
      target: finding.subject,
      severity: finding.severity,
      dryRun: true,
      message: finding.message,
    }
  }
  return {
    action: 'review_openapi_quality',
    target: finding.subject,
    severity: finding.severity,
    dryRun: true,
    message: finding.message,
  }
}

export async function runAdminPlatformSyncDiscovery(
  input: PlatformSyncDiscoveryInput = {},
): Promise<PlatformSyncDiscoveryResponse> {
  if (input.dryRun === false) {
    throw new AppsServiceError(
      'Mutacao bloqueada. Discovery com escrita/reconcile precisa de job Node separado, rollback e TDD dedicado.',
      409,
    )
  }

  const snapshot = await getAdminPlatformSync()
  const plannedActions = snapshot.drift.findings.map(mapFindingToPlannedAction)
  const failedQualityApis = snapshot.qualityGates.apis.filter(
    (api) => api.status === 'fail',
  )

  return {
    generatedAt: new Date().toISOString(),
    mode: 'dry_run',
    dryRun: true,
    writable: false,
    sourceChain: ['apigee', 'next-bff', 'next-app'],
    legacyRouteRetired: '/api/react-portal/admin/platform-sync/discovery',
    summary: {
      apiProducts: snapshot.metrics.apiProducts,
      apiProxies: snapshot.metrics.apiProxies,
      openApiSpecs: snapshot.metrics.openApiSpecs,
      driftFindings: snapshot.metrics.driftFindings,
      plannedActions: plannedActions.length,
    },
    plannedActions,
    blockedMutations: [
      {
        action: 'sync_drupal_state',
        reason:
          'Drupal state/Queue API e React reflection foram aposentados neste corte; o Node BFF só executa dry-run.',
      },
      {
        action: 'reconcile_apigee_registry',
        reason:
          'Reconcile mutável em Apigee exige job Node dedicado, testes TDD, rollback e autorização operacional.',
      },
      {
        action: 'persist_audit_snapshot',
        reason:
          'Persistência auditável do snapshot ainda não foi migrada para storage Node durável.',
      },
    ],
    warnings: failedQualityApis.map(
      (api) => `Quality gate falhou para ${api.slug}: ${api.failedRequired} requisito(s).`,
    ),
  }
}

// Helper exportado para tests verificarem a constante SELF_SERVICE.
export { SELF_SERVICE_PRODUCT_ACCESS, loadCatalogIndex }

// Projeção segura do registro de usuário para a resposta das rotas de ação de
// aprovação (approve/block/unblock). Reusa o allowlist do inventário — o hash de
// senha nunca entra no shape devolvido ao admin.
export { toAdminUserRow }
