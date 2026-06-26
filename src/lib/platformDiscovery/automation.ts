import { createAdminCatalogItem, getAdminCatalogList } from '../adminService'
import { ApiDocsStoreError } from '../apiDocsStore'
import {
  getPlatformAuditStore,
  stableChecksum,
  type PlatformAuditStore,
} from '../platformAudit/store'
import { reconcilePlatformAudit, type ReconcileResult, type ReconcileSource } from '../platformAudit/reconcile'
import { saveDiscoveryRegistry, updateDiscoveryAutomationAfterRun } from '../platformState/discoveryState'
import { runApigeeDiscoveryJob, type ApigeeDiscoveryClient, type DiscoveryProduct } from './discoveryJob'
import { withLock } from './lock'

// Execução do Apigee Discovery com efeitos (apply). Roda sob lock (run lock, TTL
// 300s) para evitar concorrência. NÃO escreve no Apigee — os únicos efeitos são
// Node-owned: rascunhos de API Doc para produtos sem cobertura + auditoria.
//
// O disparo HTTP público continua bloqueado (409) em runAdminPlatformSyncDiscovery;
// esta automação é o artefato chamado pelo worker/cron quando autorizado.

export const LOCK_DISCOVERY_RUN = 'dasa_portal_fixes_discovery_run'
const RUN_LOCK_TTL_MS = 300_000

export type DiscoveryAutomationSummary = {
  acquired: boolean
  skippedReason?: 'locked'
  discoveredProducts: number
  draftsCreated: number
  reconcile?: ReconcileResult['summary']
  checksum?: string
}

export type DiscoveryAutomationDeps = {
  client?: ApigeeDiscoveryClient
  now?: () => number
  reconcile?: (source: ReconcileSource) => Promise<ReconcileResult>
  /** Ids de API Products já cobertos pelo catálogo (default: lê o catálogo admin). */
  listCoveredProductIds?: () => Promise<string[]>
  /** Cria 1 rascunho de API Doc para um produto descoberto (default: catálogo admin). */
  createDraftDoc?: (product: DiscoveryProduct) => Promise<void>
  auditStore?: PlatformAuditStore
}

/** slug seguro a partir do id do produto. */
function slugify(id: string): string {
  return id
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200)
}

async function defaultListCoveredProductIds(): Promise<string[]> {
  const { items } = await getAdminCatalogList()
  return items.flatMap((item) => item.apiProducts)
}

async function defaultCreateDraftDoc(product: DiscoveryProduct): Promise<void> {
  try {
    await createAdminCatalogItem(
      {
        title: product.displayName || product.id,
        slug: slugify(product.id),
        summary: `API Product ${product.id} descoberto no Apigee (rascunho de discovery).`,
        body: '',
        apiProducts: [product.id],
        categories: [],
        imageUrl: null,
        openapiSpec: null,
        isPublished: false,
      },
      'discovery',
    )
  } catch (err) {
    // Slug já existe (409) → rascunho já criado num run anterior; ignora.
    if (err instanceof ApiDocsStoreError && err.statusCode === 409) return
    throw err
  }
}

export async function runPlatformDiscoveryAutomation(
  source: ReconcileSource = 'cron',
  opts: { createDraftDocs?: boolean } = {},
  deps: DiscoveryAutomationDeps = {},
): Promise<DiscoveryAutomationSummary> {
  const reconcile = deps.reconcile ?? reconcilePlatformAudit
  const listCoveredProductIds = deps.listCoveredProductIds ?? defaultListCoveredProductIds
  const createDraftDoc = deps.createDraftDoc ?? defaultCreateDraftDoc
  const auditStore = deps.auditStore ?? getPlatformAuditStore()

  const outcome = await withLock(LOCK_DISCOVERY_RUN, { ttlMs: RUN_LOCK_TTL_MS, now: deps.now }, async () => {
    const snapshot = await runApigeeDiscoveryJob({ client: deps.client })

    // Rascunhos para produtos descobertos sem cobertura no catálogo.
    let draftsCreated = 0
    if (opts.createDraftDocs) {
      const covered = new Set(await listCoveredProductIds())
      for (const product of snapshot.products) {
        if (covered.has(product.id)) continue
        await createDraftDoc(product)
        draftsCreated += 1
      }
    }

    // Reconcilia auditoria (sincroniza alertas de drift/quality gate).
    const reconcileResult = await reconcile(source)

    // Evento de auditoria do discovery (checksum do inventário).
    await auditStore.ensureSchema()
    await auditStore.insertEvent({
      source,
      eventType: 'discovery',
      severity: 'low',
      subjectType: 'platform',
      subjectId: 'discovery',
      checksum: snapshot.checksum,
      payload: { counts: snapshot.counts, draftsCreated },
    })

    // Estado de automação pós-run (#11) + último registry (#19). Best-effort:
    // estado auxiliar não deve quebrar o run de discovery.
    try {
      const at = Math.floor((deps.now ?? Date.now)() / 1000)
      await updateDiscoveryAutomationAfterRun({
        at,
        checksum: snapshot.checksum,
        summary: { counts: snapshot.counts, draftsCreated },
      })
      await saveDiscoveryRegistry(snapshot)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.warn('[platformDiscovery] atualização de estado/registry falhou (fail-soft):', message)
    }

    return {
      acquired: true as const,
      discoveredProducts: snapshot.products.length,
      draftsCreated,
      reconcile: reconcileResult.summary,
      checksum: snapshot.checksum,
    }
  })

  if (!outcome.acquired) {
    return { acquired: false, skippedReason: 'locked', discoveredProducts: 0, draftsCreated: 0 }
  }
  return outcome.result
}

export { stableChecksum }
