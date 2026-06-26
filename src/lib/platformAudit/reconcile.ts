import { randomUUID } from 'node:crypto'
import { getAdminPlatformSync, type PlatformSyncResponse } from '../adminService'
import { reconcileCredentialSnapshots, type CredentialSyncDeps } from './credentialSync'
import { enforcePublishedQualityGates, type EnforceDeps } from './enforce'
import {
  getPlatformAuditStore,
  stableChecksum,
  type AuditSeverity,
  type PlatformAuditStore,
} from './store'
import { reconcileVersionDiffs, type VersionDiffDeps } from './versionDiff'

// O bloqueio de publicação por quality gate vive em ./publicationBlock (sem
// importar este módulo) — reexportado aqui por compatibilidade dos chamadores.
export {
  recordQualityGatePublicationBlock,
  type QualityGatePublicationBlock,
} from './publicationBlock'

// Reconciliação de auditoria de plataforma. A partir do snapshot read-only do
// Platform Sync (drift + quality gates), sincroniza os alertas ativos (upsert +
// resolução dos que sumiram) e registra um evento de auditoria do run. Não muta
// Apigee nem o catálogo — só persiste auditoria Node-owned.

export type ReconcileSource = 'manual' | 'admin' | 'cron'

export type ReconcileResult = {
  message: string
  runId: string
  source: ReconcileSource
  schemaCreated: boolean
  summary: {
    driftAlerts: number
    qualityGateAlerts: number
    resolvedAlerts: number
    activeAlerts: number
    versionDiffs: number
    credentialSnapshots: number
    enforcedUnpublished: number
  }
}

type ReconcileDeps = {
  store?: PlatformAuditStore
  loadSnapshot?: () => Promise<PlatformSyncResponse>
  versionDiff?: Omit<VersionDiffDeps, 'auditStore'>
  credentialSync?: Omit<CredentialSyncDeps, 'auditStore'>
  /**
   * Despublicação automática de APIs publicadas que reprovam o gate (#2). Muta o
   * catálogo Node-owned local → opt-in (default off): um "reconcile" de admin não
   * deve despublicar por baixo. O cron/automação liga `enabled: true`.
   */
  enforce?: { enabled?: boolean; deps?: EnforceDeps }
}

/** Severidade do alerta de quality gate de publicação. */
const QGATE_SEVERITY: AuditSeverity = 'high'

export async function reconcilePlatformAudit(
  source: ReconcileSource = 'manual',
  deps: ReconcileDeps = {},
): Promise<ReconcileResult> {
  const store = deps.store ?? getPlatformAuditStore()
  const loadSnapshot = deps.loadSnapshot ?? getAdminPlatformSync

  const ensured = await store.ensureSchema()
  const snapshot = await loadSnapshot()

  const activeKeys: string[] = []

  // Drift do registry → alertas ativos.
  let driftAlerts = 0
  for (const finding of snapshot.drift.findings) {
    const alertKey = `drift:${finding.type}:${finding.subject}`
    activeKeys.push(alertKey)
    await store.syncActiveAlert({
      alertKey,
      source,
      severity: finding.severity,
      type: finding.type,
      subjectType: 'registry',
      subjectId: finding.subject,
      message: finding.message,
      payload: finding,
    })
    driftAlerts += 1
  }

  // Quality gates reprovados → alertas ativos.
  let qualityGateAlerts = 0
  for (const api of snapshot.qualityGates.apis) {
    if (api.status !== 'fail') continue
    const alertKey = `qgate:${api.slug}`
    activeKeys.push(alertKey)
    await store.syncActiveAlert({
      alertKey,
      source,
      severity: QGATE_SEVERITY,
      type: 'quality_gate_failure',
      subjectType: 'api',
      subjectId: api.slug,
      message: `Quality gate reprovado: ${api.failedRequired} requisito(s) obrigatório(s) faltando.`,
      payload: api,
    })
    qualityGateAlerts += 1
  }

  // Resolve alertas que não aparecem mais no snapshot atual.
  const resolvedAlerts = await store.resolveAlertsExcept(activeKeys)

  // Version diffs por API (operations vs snapshot anterior) + snapshots de
  // credenciais (redigidos). Persistência Node-owned; não muta Apigee/catálogo.
  const versionDiff = await reconcileVersionDiffs(source, { auditStore: store, ...deps.versionDiff })
  const credentialSync = await reconcileCredentialSnapshots(source, { auditStore: store, ...deps.credentialSync })

  // Enforce opt-in: despublica APIs publicadas que reprovam o gate (#2).
  let enforcedUnpublished = 0
  if (deps.enforce?.enabled) {
    const enforced = await enforcePublishedQualityGates(source, deps.enforce.deps)
    enforcedUnpublished = enforced.unpublished.length
  }

  // Evento de auditoria do run.
  await store.insertEvent({
    source,
    eventType: 'reconcile',
    severity: driftAlerts + qualityGateAlerts > 0 ? 'medium' : 'low',
    subjectType: 'platform',
    subjectId: 'reconcile',
    checksum: stableChecksum({
      drift: snapshot.drift.summary,
      qualityFailures: snapshot.qualityGates.blocking,
    }),
    payload: {
      driftFindings: snapshot.drift.findings.length,
      qualityGateFailures: snapshot.qualityGates.blocking,
    },
  })

  const payload = await store.readPayload()

  return {
    message: 'Reconciliação de auditoria concluída.',
    runId: randomUUID(),
    source,
    schemaCreated: ensured.created,
    summary: {
      driftAlerts,
      qualityGateAlerts,
      resolvedAlerts,
      activeAlerts: payload.activeAlerts.length,
      versionDiffs: versionDiff.versionDiffs,
      credentialSnapshots: credentialSync.credentialSnapshots,
      enforcedUnpublished,
    },
  }
}

/** Leitura do estado de auditoria persistido (4 tabelas). */
export async function getPlatformAuditPayload(deps: { store?: PlatformAuditStore } = {}) {
  const store = deps.store ?? getPlatformAuditStore()
  return store.readPayload()
}
