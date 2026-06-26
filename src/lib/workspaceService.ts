import type { CurrentUser } from './auth'
import { listAppsForUser, type App } from './appsService'
import { listCatalog } from './catalogService'

// Phase 2 Wave 6.1 refactor — port de `ReactPortalController::workspace` (PHP 849).
//
// Antes (Wave 6): chamava `listAppsForUser` + `listCatalog` + `loadSelfServiceProductIds`
// em paralelo, mas `listCatalog` JÁ chamava `loadSelfServiceProductIds`
// internamente — duplicação. E `resolveForUser` rodava 2× (uma em listCatalog,
// outra em workspace).
//
// Agora: reusa `listCatalog` apenas — já carrega items + accessPolicy. Apenas
// 1 chamada a partnerAccess + Apigee.
//
// Error swallowing: agora LOGAMOS o erro estruturado (review HIGH-OPS-01).

export type WorkspaceResponse = {
  catalogCount: number
  appCount: number
  latestApp: App | null
  partnerAccess: import('./partnerAccess').PublicAccessPayload
}

/** O(n) findMax — substitui sort O(n log n) (review MED-PERF-01). */
function pickLatestApp(apps: App[]): App | null {
  let latest: App | null = null
  for (const app of apps) {
    if (!app.lastModifiedAt) continue
    if (!latest || app.lastModifiedAt > latest.lastModifiedAt) {
      latest = app
    }
  }
  // Caso TODOS sem timestamp e apps[0] existir, retorna o primeiro (não null)
  if (!latest && apps.length > 0) return apps[0] ?? null
  return latest
}

async function safeApps(user: CurrentUser): Promise<App[]> {
  try {
    const { items } = await listAppsForUser(user)
    return items
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[workspaceService.safeApps]', message, { userId: user.id })
    return []
  }
}

type SafeCatalog = { count: number; partnerAccess: WorkspaceResponse['partnerAccess'] }

async function safeCatalog(user: CurrentUser): Promise<SafeCatalog> {
  try {
    const { items, accessPolicy } = await listCatalog(user)
    return { count: items.length, partnerAccess: accessPolicy }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[workspaceService.safeCatalog]', message, { userId: user.id })
    // Degraded — mantém o user na UI mas com sinais claros: count=0 e
    // partnerAccess com fallback que diz "filtro em modo deny / nada liberado".
    return {
      count: 0,
      partnerAccess: {
        enabled: false,
        bypass: false,
        approvalEnabled: false,
        emailNotificationsReady: false,
        fallbackMode: 'deny',
        domain: '',
        partnerLabel: '',
        group: '',
        matchedRules: [],
        allowedProducts: [],
        allowedApiSlugs: [],
        message: 'Catalogo temporariamente indisponivel.',
      },
    }
  }
}

export async function getWorkspace(user: CurrentUser): Promise<WorkspaceResponse> {
  // Apenas 2 chamadas remotas concorrentes (apps + catalog) — catalog já
  // resolve partnerAccess internamente, sem duplicar a chamada Apigee.
  const [apps, catalog] = await Promise.all([safeApps(user), safeCatalog(user)])

  return {
    catalogCount: catalog.count,
    appCount: apps.length,
    latestApp: pickLatestApp(apps),
    partnerAccess: catalog.partnerAccess,
  }
}
