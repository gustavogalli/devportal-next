import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import {
  addApiProductsToDeveloperAppKey,
  createDeveloperApp,
  deleteDeveloperApp,
  deleteDeveloperAppCredential,
  generateDeveloperAppCredential,
  getDeveloper,
  getDeveloperApp,
  listDeveloperApps,
  revokeDeveloperAppCredential,
  updateDeveloperApp,
  type ApigeeApp,
  type ApigeeAppCredential,
} from './apigee'
import type { CurrentUser } from './auth'
import {
  loadPartnerAccessConfig,
  resolveForUser,
  type ResolvedAccess,
} from './partnerAccess'
import { loadAllProductIds, loadSelfServiceProductIds } from './productsService'
import { extractUpstreamStatus } from './upstreamError'

// Phase 2 Wave 5 (list) + Wave 6 (detail + credentials) + Wave 7.1 (create/update/delete).
// Port de `ReactPortalController` apps* + DRR-010/011/012 enforcement.

// --- Error classes p/ route handler distinguir 4xx vs 5xx ---

export class AppsServiceError extends Error {
  readonly statusCode: number
  readonly details?: Record<string, string>
  // Review D.1 — Error.cause permite preservar stack chain pra debug.
  constructor(
    message: string,
    statusCode: number,
    details?: Record<string, string>,
    cause?: unknown,
  ) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'AppsServiceError'
    this.statusCode = statusCode
    this.details = details
  }
}

// --- Mapping (Wave 5) ---

export type AppCredential = {
  consumerKey: string
  consumerSecretAvailable: boolean
  status: string
  issuedAt: string
  // CRED-MAP-SHAPE — `expiresAt` é um inteiro de segundos Unix (paridade com o
  // contrato do portal) ou `null` para "nunca expira" (sentinel -1/0/ausente).
  expiresAt: number | null
  apiProducts: string[]
}

export type App = {
  id: string
  name: string
  status: string
  callbackUrl: string
  createdAt: string
  lastModifiedAt: string
  credentials: AppCredential[]
}

export type AppsResponse = {
  items: App[]
}

function timestampToIso(value: string | undefined): string {
  if (!value || value === '-1') return ''
  const ms = Number(value)
  if (!Number.isFinite(ms) || ms <= 0) return ''
  return new Date(ms).toISOString()
}

/**
 * CRED-MAP-SHAPE — converte um timestamp Apigee em ms (string) para um inteiro
 * de **segundos Unix**, ou `null` quando não há expiração (sentinel `-1`, `0`,
 * ausente ou malformado).
 */
function timestampToUnixSeconds(value: string | undefined): number | null {
  if (!value || value === '-1') return null
  const ms = Number(value)
  if (!Number.isFinite(ms) || ms <= 0) return null
  // Contrato: inteiro POSITIVO de segundos ou null. Um valor sub-segundo desde o
  // epoch (ms < 1000) não é uma expiração real (Apigee usa -1 ou ms no futuro);
  // floor→0 vira null para nunca emitir o ambíguo `0`.
  const seconds = Math.floor(ms / 1000)
  return seconds > 0 ? seconds : null
}

function mapCredential(c: ApigeeAppCredential): AppCredential {
  return {
    consumerKey: c.consumerKey ?? '',
    consumerSecretAvailable: (c.consumerSecret ?? '') !== '',
    status: c.status ?? 'unknown',
    issuedAt: timestampToIso(c.issuedAt),
    expiresAt: timestampToUnixSeconds(c.expiresAt),
    apiProducts: (c.apiProducts ?? [])
      .map((p) => p.apiproduct ?? '')
      .filter((s) => s !== ''),
  }
}

/** Lê o valor de um atributo Apigee (case-sensitive) ou `undefined`. */
function attributeValue(app: ApigeeApp, name: string): string | undefined {
  return (app.attributes ?? []).find((a) => a.name === name)?.value || undefined
}

export function mapDeveloperApp(app: ApigeeApp): App {
  // APPS-CREATE-MACHINENAME-DERIVE — o nome de exibição vem do atributo
  // `DisplayName` (onde o create guarda o original); cai no `displayName`
  // nativo, depois no machineName (`name`) e por fim no `appId`.
  const displayName =
    attributeValue(app, 'DisplayName') || app.displayName || app.name || app.appId || ''
  return {
    id: app.appId ?? app.name ?? '',
    name: displayName,
    status: app.status ?? 'unknown',
    callbackUrl: app.callbackUrl ?? '',
    createdAt: timestampToIso(app.createdAt),
    lastModifiedAt: timestampToIso(app.lastModifiedAt),
    credentials: (app.credentials ?? []).map(mapCredential),
  }
}

// --- Reads (Waves 5/6) ---

export async function listAppsForUser(user: CurrentUser): Promise<AppsResponse> {
  const response = await listDeveloperApps(user.email, { expand: true })
  const items = (response.app ?? [])
    .filter((a) => (a.appId ?? a.name ?? '') !== '')
    .map(mapDeveloperApp)
  return { items }
}

export async function getAppForUser(
  user: CurrentUser,
  appNameOrId: string,
): Promise<App> {
  const raw = await getDeveloperApp(user.email, appNameOrId)
  return mapDeveloperApp(raw)
}

export async function listCredentialsForUserApp(
  user: CurrentUser,
  appNameOrId: string,
): Promise<{ items: AppCredential[] }> {
  const app = await getAppForUser(user, appNameOrId)
  return { items: app.credentials }
}

// --- Validation schemas (Wave 7.1) ---

// DRR-012 — callbackUrl HTTPS-only. Localhost expandido (review B.2):
// inclui IPv6 `::1` e `0.0.0.0` (Docker / dev networks).
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0'])
const callbackUrlSchema = z.string().refine(
  (url) => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:') return true
      if (parsed.protocol === 'http:') {
        // Node WHATWG URL pode retornar hostname IPv6 COM ou SEM brackets
        // dependendo da versão. Normaliza removendo `[` e `]`.
        const host = parsed.hostname.replace(/^\[|\]$/g, '')
        return LOCAL_HOSTS.has(host)
      }
      return false
    } catch {
      return false
    }
  },
  { message: 'Informe uma callback URL HTTPS valida.' },
)

// Review B.1 — espaço NÃO permitido no nome (URL semantics + Apigee path).
const appNameSchema = z
  .string()
  .min(1, { message: 'Informe o nome da aplicacao.' })
  .max(80)
  .regex(/^[a-zA-Z0-9._-]+$/, { message: 'Nome contem caracteres invalidos.' })

// Review F.2 — `.strict()` rejeita campos extras (defesa contra body injection).
export const createAppBodySchema = z
  .object({
    name: appNameSchema,
    callbackUrl: callbackUrlSchema,
    apiProducts: z.array(z.string().min(1)).min(1, {
      message: 'Selecione ao menos um produto.',
    }),
  })
  .strict()

export const updateAppBodySchema = z
  .object({
    name: appNameSchema.optional(),
    callbackUrl: callbackUrlSchema.optional(),
    apiProducts: z.array(z.string().min(1)).optional(),
    status: z.enum(['approved', 'revoked']).optional(),
  })
  .strict()

export type CreateAppBody = z.infer<typeof createAppBodySchema>
export type UpdateAppBody = z.infer<typeof updateAppBodySchema>

// --- DRR helpers ---

/**
 * DRR-011 — valida que os products escolhidos estão em
 * `access.allowedProducts` (ou bypass). Lança AppsServiceError 403 se algum
 * product não autorizado.
 */
function ensureProductsAllowed(
  apiProducts: string[],
  access: ResolvedAccess,
): void {
  if (access.bypass) return
  const allowed = new Set(access.allowedProducts)
  const violating = apiProducts.filter((p) => !allowed.has(p))
  if (violating.length > 0) {
    throw new AppsServiceError(
      'Algum produto selecionado nao esta liberado para autosservico.',
      403,
      { apiProducts: violating.join(', ') },
    )
  }
}

/**
 * APPS-CREATE-MACHINENAME-DERIVE — deriva um identificador de máquina URL-safe
 * a partir de um nome de exibição: trim → lowercase → qualquer run de
 * não-`[a-z0-9]` vira um único hífen → remove hífens das pontas → limita a 128
 * chars. Pode devolver `''` (ex.: nome só de símbolos) — o chamador valida.
 */
export function deriveAppMachineName(displayName: string): string {
  return displayName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128)
}

async function resolveAccessForUser(user: CurrentUser): Promise<ResolvedAccess> {
  const config = loadPartnerAccessConfig()
  const availableProductIds = await loadSelfServiceProductIds()
  return resolveForUser(user, config, availableProductIds, [])
}

/**
 * DRR-010 — confirma que o developer está registrado em Apigee. Sem isso,
 * `createDeveloperApp` resulta em 404 do Apigee — mas a UX é melhor com 409
 * + mensagem direcionando o usuário a completar cadastro.
 */
async function ensureDeveloperExists(user: CurrentUser): Promise<void> {
  try {
    await getDeveloper(user.email)
  } catch (err) {
    const status = extractUpstreamStatus(err)
    if (status === 404) {
      throw new AppsServiceError(
        'Complete o cadastro do parceiro antes de criar um app.',
        409,
        undefined,
        err,
      )
    }
    // Re-throw com contexto para route handler distinguir cenário.
    throw err
  }
}

// --- Mutations (Wave 7.1) ---

export async function createAppForUser(
  user: CurrentUser,
  body: CreateAppBody,
): Promise<App> {
  // Review C.2 — DRR-010 (developer exists) e DRR-011 prerequisites
  // (resolve access) são independentes — rodar em paralelo.
  // Note: usa Promise.all (não allSettled) porque se DRR-010 falha,
  // não faz sentido proceder mesmo que access tenha resolvido.
  const [, access] = await Promise.all([
    ensureDeveloperExists(user), // DRR-010
    resolveAccessForUser(user),
  ])
  ensureProductsAllowed(body.apiProducts, access) // DRR-011

  // APPS-CREATE-MACHINENAME-DERIVE — o `name` enviado ao Apigee é o machineName
  // derivado (path-safe); o nome digitado é preservado no atributo `DisplayName`.
  const displayName = body.name.trim()
  const machineName = deriveAppMachineName(body.name)
  if (machineName === '') {
    throw new AppsServiceError(
      'O nome informado nao gera um identificador valido de app.',
      422,
      { name: body.name },
    )
  }

  const created = await createDeveloperApp(user.email, {
    name: machineName,
    apiProducts: body.apiProducts,
    callbackUrl: body.callbackUrl, // DRR-012 já validado no Zod
    attributes: [{ name: 'DisplayName', value: displayName }],
  })
  return mapDeveloperApp(created)
}

/**
 * Faz upsert do atributo `DisplayName` numa lista de atributos preservando os
 * demais. Sem novo nome (`name === undefined`) devolve a lista intacta. O update
 * do Apigee SUBSTITUI a lista de atributos pela enviada — reenviar os atuais
 * evita apagar `DisplayName` (ou outros) ao editar só o callback.
 */
function upsertDisplayNameAttribute(
  existing: { name: string; value: string }[],
  name: string | undefined,
): { name: string; value: string }[] {
  if (name === undefined) return existing
  const withoutDisplay = existing.filter((a) => a.name !== 'DisplayName')
  return [...withoutDisplay, { name: 'DisplayName', value: name.trim() }]
}

export async function updateAppForUser(
  user: CurrentUser,
  appNameOrId: string,
  body: UpdateAppBody,
): Promise<App> {
  if (body.apiProducts && body.apiProducts.length > 0) {
    const access = await resolveAccessForUser(user)
    ensureProductsAllowed(body.apiProducts, access)
  }
  // APP-EDIT-DISPLAYNAME — editar o "nome" altera o rótulo de exibição (atributo
  // `DisplayName`), não a identidade do app — que é o segmento de path
  // `appNameOrId`, imutável. Espelha o round-trip do create (machineName estável
  // + `DisplayName` no atributo, lido por `mapDeveloperApp`).
  //
  // O update do Apigee substitui a lista de atributos pela enviada; por isso
  // carregamos os atributos atuais e fazemos upsert do `DisplayName` — assim
  // editar só o callback não apaga o nome de exibição. O load também garante um
  // 404 limpo cedo se o app não existe.
  const current = await getDeveloperApp(user.email, appNameOrId)
  const attributes = upsertDisplayNameAttribute(current.attributes ?? [], body.name)
  const updated = await updateDeveloperApp(user.email, appNameOrId, {
    callbackUrl: body.callbackUrl,
    status: body.status,
    apiProducts: body.apiProducts,
    attributes,
  })
  return mapDeveloperApp(updated)
}

export async function deleteAppForUser(
  user: CurrentUser,
  appNameOrId: string,
): Promise<void> {
  await deleteDeveloperApp(user.email, appNameOrId)
}

// --- Credentials (Wave 7.2) ---

/**
 * CRED-HAS-CHECK — a `consumerKey` pertence ao app? Comparação exata sobre as
 * credenciais já mapeadas do app.
 */
export function hasCredential(app: App, consumerKey: string): boolean {
  return app.credentials.some((c) => c.consumerKey === consumerKey)
}

/**
 * APPS-OWNERSHIP-GUARD + CRED-HAS-CHECK — carrega o app do developer (o path do
 * Apigee usa o e-mail do user, então só retorna apps que ele possui) e confirma
 * que a `consumerKey` está nele; lança `AppsServiceError` 404 caso contrário.
 * Dá um 404 limpo e antecipado, além de uma checagem explícita de posse por
 * cima do isolamento de path do Apigee.
 */
async function assertOwnsCredential(
  user: CurrentUser,
  appNameOrId: string,
  consumerKey: string,
): Promise<void> {
  const app = await getAppForUser(user, appNameOrId)
  if (!hasCredential(app, consumerKey)) {
    throw new AppsServiceError('Credencial nao encontrada.', 404)
  }
}

/**
 * Revoga uma credential (status='revoked' no Apigee). Credential continua
 * existindo — só não autentica mais. Para apagar definitivamente, usar
 * `deleteCredentialForUserApp`.
 *
 * NUNCA expõe `consumerSecret` no retorno (vide `mapCredential`).
 */
export async function revokeCredentialForUserApp(
  user: CurrentUser,
  appNameOrId: string,
  consumerKey: string,
): Promise<AppCredential> {
  await assertOwnsCredential(user, appNameOrId, consumerKey)
  const raw = await revokeDeveloperAppCredential(user.email, appNameOrId, consumerKey)
  return mapCredential(raw)
}

/**
 * Remove permanentemente uma credential. Operação destrutiva — user perde
 * consumerKey/secret. UX deve confirmar antes de chamar.
 */
export async function deleteCredentialForUserApp(
  user: CurrentUser,
  appNameOrId: string,
  consumerKey: string,
): Promise<void> {
  await assertOwnsCredential(user, appNameOrId, consumerKey)
  await deleteDeveloperAppCredential(user.email, appNameOrId, consumerKey)
}

// --- Credential generation (Fase 4 — createCredential) ---

/** TTL padrão da credencial gerada: 90 dias em ms. */
export const DEFAULT_CREDENTIAL_TTL_MS = 7_776_000_000

/**
 * Products de suporte anexados a TODA credencial nova — habilitam a credencial
 * a obter token e falar com o IdP OIDC. Só entram se existirem na org (senão o
 * Apigee rejeitaria um product desconhecido).
 */
const CREDENTIAL_SUPPORT_PRODUCTS = ['token-service-product', 'oidc-idp-product'] as const

/**
 * Escolhe a credencial cujos products serão herdados pela nova credencial:
 * a credencial `approved` mais recente (por `issuedAt`). Sem nenhuma approved,
 * cai na credencial mais recente independente de status. `null` se o app não
 * tem credenciais.
 */
export function preferredCredential(app: App): AppCredential | null {
  if (app.credentials.length === 0) return null
  // ISO-8601 UTC ordena lexicograficamente; `issuedAt` vazio vai para o fim.
  const byIssuedDesc = (a: AppCredential, b: AppCredential): number =>
    b.issuedAt.localeCompare(a.issuedAt)
  const approved = app.credentials
    .filter((c) => c.status.toLowerCase() === 'approved')
    .sort(byIssuedDesc)
  if (approved.length > 0) return approved[0]!
  return [...app.credentials].sort(byIssuedDesc)[0]!
}

/**
 * Normaliza os products pedidos (strval + únicos + sem vazios) e anexa os
 * support products que existirem na org (`availableProductIds`), sem duplicar.
 */
export function withCredentialSupportProducts(
  requestedProducts: string[],
  availableProductIds: string[],
): string[] {
  const result = [
    ...new Set(requestedProducts.map((p) => String(p)).filter((p) => p !== '')),
  ]
  const available = new Set(availableProductIds)
  for (const supportProduct of CREDENTIAL_SUPPORT_PRODUCTS) {
    if (available.has(supportProduct) && !result.includes(supportProduct)) {
      result.push(supportProduct)
    }
  }
  return result
}

/**
 * Gera uma credencial nova num app do usuário (gap nº1 — createCredential).
 *
 * Fluxo: carrega o app (ownership via path do developer no Apigee → 404 se não
 * é dono) → herda os products da credencial preferida (422 se o app não tem
 * products a herdar) → revalida DRR-011 contra o self-service atual, filtrando
 * os que saíram (409 se sobrar vazio) → anexa support products + TTL de 90 dias
 * → gera a credencial → recarrega e devolve o app inteiro (com a nova chave).
 */
export async function createCredentialForUserApp(
  user: CurrentUser,
  appNameOrId: string,
): Promise<App> {
  const app = await getAppForUser(user, appNameOrId)

  const preferred = preferredCredential(app)
  const baseProducts = preferred ? preferred.apiProducts : []
  if (baseProducts.length === 0) {
    throw new AppsServiceError(
      'O app nao possui produtos para gerar uma nova credencial.',
      422,
    )
  }

  // DRR-011 — revalida contra o self-service atual; produtos que deixaram de
  // ser self-service são descartados. Admin/bypass mantém todos.
  const access = await resolveAccessForUser(user)
  const stillAllowed = access.bypass
    ? baseProducts
    : baseProducts.filter((p) => access.allowedProducts.includes(p))
  if (stillAllowed.length === 0) {
    throw new AppsServiceError(
      'Os produtos do app nao estao mais disponiveis para autosservico.',
      409,
    )
  }

  const availableProductIds = await loadAllProductIds()
  const apiProducts = withCredentialSupportProducts(stillAllowed, availableProductIds)

  // Contrato real do Apigee HML: o cliente gera consumerKey/secret (o keys/create
  // não os gera) e os produtos são vinculados num 2º passo. Sem keyExpiresIn.
  const consumerKey = randomBytes(24).toString('hex') // 48 chars hex
  const consumerSecret = randomBytes(16).toString('hex') // 32 chars hex
  await generateDeveloperAppCredential(user.email, appNameOrId, {
    consumerKey,
    consumerSecret,
  })
  try {
    await addApiProductsToDeveloperAppKey(user.email, appNameOrId, consumerKey, apiProducts)
  } catch (err) {
    // Rollback best-effort: o 2º passo (vincular produtos) falhou — remove a
    // credencial recém-criada para não deixar uma key órfã (sem produtos) no app.
    // Se o cleanup também falhar, ainda propaga o erro original do 2º passo.
    try {
      await deleteDeveloperAppCredential(user.email, appNameOrId, consumerKey)
    } catch {
      // ignore — propaga o erro original abaixo
    }
    throw err
  }

  // Resposta = app inteiro recarregado, já com a credencial recém-criada.
  return getAppForUser(user, appNameOrId)
}
