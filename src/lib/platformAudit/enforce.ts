import { listPublishedApiDocs, updateApiDocForAdmin, type ApiDocRecord } from '../apiDocsStore'
import { parseSpecMeta } from '../spec/specMeta'
import type { QualityGate } from '../spec/types'
import { recordQualityGatePublicationBlock, type QualityGatePublicationBlock } from './publicationBlock'

// Enforce de quality gate em APIs já publicadas (AUDIT-ENFORCE-PUBLISHED-QGATE):
// despublica automaticamente (isPublished=false) as APIs publicadas que reprovam
// os requisitos obrigatórios do gate e registra o bloqueio na auditoria. Espelha
// o entity_presave do portal aplicado em lote. Só muta o catálogo Node-owned.

export type EnforceResult = {
  /** Slugs despublicados por reprovar o gate. */
  unpublished: string[]
  /** Slugs que passaram e seguem publicados. */
  passed: string[]
}

export type EnforceDeps = {
  loadPublished?: () => Promise<ApiDocRecord[]>
  evaluateGate?: (doc: ApiDocRecord) => QualityGate
  unpublish?: (id: string, source: string) => Promise<void>
  recordBlock?: (block: QualityGatePublicationBlock) => Promise<void>
}

function defaultEvaluateGate(doc: ApiDocRecord): QualityGate {
  return parseSpecMeta(doc.openapiSpec).qualityGate
}

async function defaultUnpublish(id: string, source: string): Promise<void> {
  await updateApiDocForAdmin(id, { isPublished: false }, source)
}

export async function enforcePublishedQualityGates(
  source: string,
  deps: EnforceDeps = {},
): Promise<EnforceResult> {
  const loadPublished = deps.loadPublished ?? listPublishedApiDocs
  const evaluateGate = deps.evaluateGate ?? defaultEvaluateGate
  const unpublish = deps.unpublish ?? defaultUnpublish
  const recordBlock = deps.recordBlock ?? recordQualityGatePublicationBlock

  const docs = await loadPublished()
  const unpublished: string[] = []
  const passed: string[] = []

  for (const doc of docs) {
    const gate = evaluateGate(doc)
    if (gate.failedRequired > 0) {
      await unpublish(doc.id, source)
      const detail = gate.checks
        .filter((check) => check.required && check.status !== 'pass')
        .map((check) => check.message)
        .join(' ')
      await recordBlock({
        subjectId: doc.slug,
        title: doc.title,
        failedRequired: gate.failedRequired,
        detail: detail || undefined,
        source,
      })
      unpublished.push(doc.slug)
    } else {
      passed.push(doc.slug)
    }
  }

  return { unpublished, passed }
}
