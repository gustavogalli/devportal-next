import { listPublishedApiDocs } from '../apiDocsStore'
import { extractOperationMetadata } from '../spec/extract'
import { parseSpec } from '../spec/parse'
import {
  diffOperationFingerprints,
  fingerprintOperations,
  getOperationSnapshotStore,
  operationSetChecksum,
  type OperationSnapshotStore,
} from './operationSnapshotStore'
import { getPlatformAuditStore, type PlatformAuditStore } from './store'

// Reconciliação de version diffs: para cada API publicada, computa o conjunto de
// operações (fingerprint estável por operação) e compara com o snapshot anterior
// por slug. Quando muda, persiste um version diff (added/removed/changed) e
// atualiza o snapshot de operações. Não muta Apigee nem o catálogo.

export type ApiOperationsInput = {
  slug: string
  title: string
  version: string
  operations: ReadonlyArray<{ method?: unknown; path?: unknown; operationId?: unknown }>
}

export type VersionDiffSummary = { apisScanned: number; versionDiffs: number }

export type VersionDiffDeps = {
  auditStore?: PlatformAuditStore
  operationStore?: OperationSnapshotStore
  loadApiOperations?: () => Promise<ApiOperationsInput[]>
}

/** Default: APIs publicadas do catálogo Node, operações extraídas da spec. */
async function defaultLoadApiOperations(): Promise<ApiOperationsInput[]> {
  const docs = await listPublishedApiDocs()
  return docs.map((doc) => {
    const spec = parseSpec(doc.openapiSpec)
    const operations = spec ? extractOperationMetadata(spec) : []
    return { slug: doc.slug, title: doc.title, version: String(doc.version), operations }
  })
}

export async function reconcileVersionDiffs(
  source: string,
  deps: VersionDiffDeps = {},
): Promise<VersionDiffSummary> {
  const auditStore = deps.auditStore ?? getPlatformAuditStore()
  const operationStore = deps.operationStore ?? getOperationSnapshotStore()
  const loadApiOperations = deps.loadApiOperations ?? defaultLoadApiOperations

  await operationStore.ensureSchema()
  const apis = await loadApiOperations()

  let versionDiffs = 0
  for (const api of apis) {
    const fingerprints = fingerprintOperations(api.operations)
    const currentChecksum = operationSetChecksum(fingerprints)
    const previous = await operationStore.getOperationSnapshot(api.slug)

    if (previous && previous.checksum === currentChecksum) continue // sem mudança

    const diff = diffOperationFingerprints(previous?.operations ?? [], fingerprints)
    if (diff.added.length || diff.removed.length || diff.changed.length) {
      await auditStore.persistVersionDiff({
        source,
        apiSlug: api.slug,
        apiTitle: api.title,
        version: api.version,
        previousChecksum: previous?.checksum ?? null,
        currentChecksum,
        addedCount: diff.added.length,
        removedCount: diff.removed.length,
        changedCount: diff.changed.length,
        payload: { added: diff.added, removed: diff.removed, changed: diff.changed },
      })
      versionDiffs += 1
    }

    await operationStore.saveOperationSnapshot({
      slug: api.slug,
      version: api.version,
      checksum: currentChecksum,
      operations: fingerprints,
    })
  }

  return { apisScanned: apis.length, versionDiffs }
}
