import { getDeveloper } from './apigee'
import type { CurrentUser } from './auth'
import { listAppsForUser } from './appsService'
import { loadCatalogIndex } from './catalogService'
import {
  loadPartnerAccessConfig,
  resolveForUser,
  toPublicPayload,
  type PublicAccessPayload,
} from './partnerAccess'
import { loadSelfServiceProductIds } from './productsService'

// Port de `ReactPortalController::profile` (linha 828) para TS.
//
// Wave 5.2 cleanup:
// - `loadSelfServiceProductIds` movido para `productsService.ts` (acoplamento
//   correto: profile não é dono do conceito).
// - `appCount` agora REAL via `listAppsForUser` (antes era 0 hardcoded). Se
//   falhar (developer não registrado), cai pra 0 silenciosamente — não
//   bloqueia o profile load.
//
// Diferenças vs PHP que permanecem (Phase 5 NextAuth resolve):
// - `firstName`/`lastName` vazios (não temos campos do user store ainda).
// - `developerId` null (vem do Drupal field `apigee_edge_developer_id`).

export type Profile = {
  uid: string
  email: string
  username: string
  firstName: string
  lastName: string
  displayName: string
  developerId: string | null
  roles: string[]
  appCount: number
  partnerAccess: PublicAccessPayload
}

function usernameFromEmail(email: string, fallback: string): string {
  const at = email.indexOf('@')
  if (at <= 0) return fallback
  return email.slice(0, at)
}

async function safeAppCount(user: CurrentUser): Promise<number> {
  try {
    const { items } = await listAppsForUser(user)
    return items.length
  } catch {
    // Developer pode não estar registrado no Apigee ainda — Apigee 404 não
    // deve impedir leitura de profile. Retorna 0; cliente já sabe que se
    // appCount=0 ele clica em "Criar app" pra registrar.
    return 0
  }
}

/** developerId Apigee do perfil (#7). Graceful: sem config/developer → null. */
async function safeDeveloperId(user: CurrentUser): Promise<string | null> {
  try {
    const developer = await getDeveloper(user.email)
    return developer.developerId ?? null
  } catch {
    return null
  }
}

/** Slugs do catálogo p/ o partner-access filtrar APIs visíveis (#19). Graceful → []. */
async function safeCatalogSlugs(): Promise<string[]> {
  try {
    const index = await loadCatalogIndex()
    return index.all.map((item) => item.slug).filter(Boolean)
  } catch {
    return []
  }
}

/** displayName = "first last" (trim) com fallback no username (#18). */
function deriveDisplayName(firstName: string, lastName: string, username: string): string {
  return `${firstName} ${lastName}`.trim() || username
}

export async function getProfile(user: CurrentUser): Promise<Profile> {
  const [availableProductIds, appCount, developerId, catalogSlugs] = await Promise.all([
    loadSelfServiceProductIds(),
    safeAppCount(user),
    safeDeveloperId(user),
    safeCatalogSlugs(),
  ])
  const config = loadPartnerAccessConfig()
  const access = resolveForUser(user, config, availableProductIds, catalogSlugs)

  // Dados reais quando a sessão resolve contra o store (prod); fallbacks no dev/test.
  const username = user.username ?? usernameFromEmail(user.email, user.id)
  const firstName = user.firstName ?? ''
  const lastName = user.lastName ?? ''

  return {
    uid: user.uid != null ? String(user.uid) : user.id,
    email: user.email,
    username,
    firstName,
    lastName,
    displayName: deriveDisplayName(firstName, lastName, username),
    developerId,
    roles: [...user.roles],
    appCount,
    partnerAccess: toPublicPayload(access),
  }
}
