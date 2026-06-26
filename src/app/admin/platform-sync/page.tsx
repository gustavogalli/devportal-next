import { bffJson } from '@/lib/bffClient'
import type { PlatformSyncResponse } from '@/lib/adminService'
import { RequireAccess } from '@/components/RequireAccess'
import { PlatformSyncActions } from '@/components/PlatformSyncActions'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Platform Sync' }

// Console admin — Platform Sync (/admin/platform-sync). Leitura agregada do
// registry/inventário + drift + quality gates + auditoria. Server Component
// read-only que consome GET /api/portal/admin/platform-sync (a rota já existe).
// Ações mutantes (discovery/reconcile) entram como client component à parte.

export const dynamic = 'force-dynamic'

function SyncHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Platform Sync</h1>
      <p>Inventário do registry, drift de configuração, quality gates e auditoria da plataforma.</p>
    </div>
  )
}

const METRIC_LABELS: Array<[keyof PlatformSyncResponse['metrics'], string]> = [
  ['apiProducts', 'API Products'],
  ['apiProxies', 'Proxies'],
  ['openApiSpecs', 'Specs OpenAPI'],
  ['environments', 'Ambientes'],
  ['developers', 'Developers'],
  ['apps', 'Apps'],
  ['credentials', 'Credenciais'],
  ['versions', 'Versões'],
  ['driftFindings', 'Drift'],
  ['qualityGateFailures', 'Gate reprovado'],
]

export async function AdminPlatformSyncContent() {
  let data: PlatformSyncResponse
  try {
    data = await bffJson<PlatformSyncResponse>('/api/portal/admin/platform-sync')
  } catch {
    return (
      <section className="page-stack">
        <SyncHeading />
        <div className="status-panel danger" role="status">
          <strong>Platform Sync indisponível</strong>
          <p>Não foi possível carregar o estado da plataforma agora. Tente novamente.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <SyncHeading />

      <PlatformSyncActions />

      <div className="metric-grid">
        {METRIC_LABELS.map(([key, label]) => (
          <article className="metric-card" key={key}>
            <span className="metric-value">{data.metrics[key]}</span>
            <span className="metric-label">{label}</span>
          </article>
        ))}
      </div>

      <article className="status-panel" role="status">
        <strong>Drift de configuração — {data.drift.status === 'clean' ? 'limpo' : 'atenção'}</strong>
        {data.drift.findings.length === 0 ? (
          <p>Nenhum drift entre o registry e o catálogo.</p>
        ) : (
          <ul className="finding-list">
            {data.drift.findings.map((finding) => (
              <li key={`${finding.type}:${finding.subject}`}>
                <span className={`tag severity-${finding.severity}`}>{finding.severity}</span>
                <span>{finding.message}</span>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="status-panel" role="status">
        <strong>
          Quality gates — {data.qualityGates.status === 'pass' ? 'todos passam' : `${data.qualityGates.blocking} bloqueando`}
        </strong>
        {data.qualityGates.apis.filter((api) => api.status === 'fail').length === 0 ? (
          <p>Nenhuma API publicada reprova os requisitos obrigatórios.</p>
        ) : (
          <ul className="finding-list">
            {data.qualityGates.apis
              .filter((api) => api.status === 'fail')
              .map((api) => (
                <li key={api.slug}>
                  <span className="tag severity-high">{api.failedRequired} faltando</span>
                  <span>{api.title}</span>
                </li>
              ))}
          </ul>
        )}
      </article>

      <article className="status-panel" role="status">
        <strong>Auditoria — {data.audit.status === 'configured' ? 'configurada' : 'não configurada'}</strong>
        <dl className="api-card-meta">
          <dt>Alertas ativos</dt>
          <dd>{data.audit.activeAlerts.length}</dd>
          <dt>Diffs de versão</dt>
          <dd>{data.audit.versionDiffs.length}</dd>
          <dt>Snapshots de credencial</dt>
          <dd>{data.audit.credentialSnapshots.length}</dd>
        </dl>
      </article>
    </section>
  )
}

export default function AdminPlatformSyncPage() {
  return (
    <RequireAccess adminOnly>
      <AdminPlatformSyncContent />
    </RequireAccess>
  )
}
