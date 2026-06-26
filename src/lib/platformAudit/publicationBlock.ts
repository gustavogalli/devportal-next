import { ApiDocsStoreError } from '../apiDocsStore'
import { getPlatformAuditStore, stableChecksum, type PlatformAuditStore } from './store'

// Bloqueio de publicação por quality gate: persiste um alerta ativo + evento de
// auditoria quando uma API publicada (ou tentativa de publicação) reprova os
// requisitos obrigatórios do gate. Lar do `recordQualityGatePublicationBlock`
// (sem importar reconcile → evita ciclo com o enforce).

export type QualityGatePublicationBlock = {
  subjectId: string
  title: string
  failedRequired: number
  /** Mensagem dos checks obrigatórios reprovados (detalhe do quality gate). */
  detail?: string
  /** Origem do bloqueio (admin/cron/manual). */
  source?: string
}

/**
 * Persiste um alerta + evento de bloqueio de publicação por quality gate
 * (QGATE-PUBLICATION-BLOCK-PERSIST). O chamador trata erro como fail-soft para
 * não quebrar a resposta da rota de catálogo.
 */
export async function recordQualityGatePublicationBlock(
  block: QualityGatePublicationBlock,
  deps: { store?: PlatformAuditStore } = {},
): Promise<void> {
  const store = deps.store ?? getPlatformAuditStore()
  await store.ensureSchema()
  const message = `Publicação bloqueada: ${block.failedRequired} requisito(s) obrigatório(s) do quality gate faltando.`
  await store.syncActiveAlert({
    alertKey: `qgate_publish_block:${block.subjectId}`,
    source: block.source ?? 'admin',
    severity: 'high',
    type: 'quality_gate_publication_block',
    subjectType: 'api',
    subjectId: block.subjectId,
    message,
    payload: { title: block.title, failedRequired: block.failedRequired, detail: block.detail },
  })
  await store.insertEvent({
    source: block.source ?? 'admin',
    eventType: 'publish_blocked',
    severity: 'high',
    subjectType: 'api',
    subjectId: block.subjectId,
    checksum: stableChecksum({ subjectId: block.subjectId, failedRequired: block.failedRequired }),
    payload: { title: block.title, failedRequired: block.failedRequired, detail: block.detail },
  })
}

/**
 * Best-effort: se o erro for um bloqueio de publicação por quality gate (422
 * com mensagem de "quality gate"), persiste o alerta/evento de auditoria.
 *
 * Fail-soft — nunca lança: a resposta da rota de catálogo não pode quebrar
 * porque a trilha de auditoria falhou (ex.: tabela ainda não migrada em HML).
 */
export async function persistPublicationBlockIfQualityGate(
  err: unknown,
  ctx: { subjectId: string; title: string },
): Promise<void> {
  if (!(err instanceof ApiDocsStoreError)) return
  if (err.statusCode !== 422 || !/quality gate/i.test(err.message)) return
  const detail = err.details
    ? Object.values(err.details).filter(Boolean).join(' ')
    : undefined
  try {
    await recordQualityGatePublicationBlock({
      subjectId: ctx.subjectId || '(novo)',
      title: ctx.title,
      failedRequired: 1,
      detail,
    })
  } catch (persistErr) {
    const message = persistErr instanceof Error ? persistErr.message : String(persistErr)
    console.warn('[publicationBlock] persistência de bloqueio falhou (fail-soft):', message)
  }
}
