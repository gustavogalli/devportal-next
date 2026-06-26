import { bffJson } from '@/lib/bffClient'
import type { AdminPartnerAccessResponse } from '@/lib/adminService'
import { RequireAccess } from '@/components/RequireAccess'
import { PartnerAccessEditor } from '@/components/PartnerAccessEditor'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Partner Access' }

// Phase 3 Wave 12 batch 4 (re)entregue 2026-06-19 — Admin partner-access
// (/admin/partner-access). Read-only nesta wave: mostra a matriz domínio/grupo
// e a config de aprovação. A edição (POST) e pendingApprovals reais dependem
// de storage durável (Q-ADMIN-04) e de endpoint Drupal custom
// (Q-ADMIN-PENDING-01). default = <RequireAccess adminOnly>.

export const dynamic = 'force-dynamic'

function PartnerAccessHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Acesso de parceiro</h1>
      <p>
        Matriz domínio/grupo que governa o que cada parceiro enxerga no catálogo
        e nos products.
      </p>
    </div>
  )
}

function enabledLabel(enabled: boolean): string {
  return enabled ? 'ativado' : 'desativado'
}

export async function AdminPartnerAccessContent() {
  let data: AdminPartnerAccessResponse
  try {
    data = await bffJson<AdminPartnerAccessResponse>(
      '/api/portal/admin/partner-access',
    )
  } catch {
    return (
      <section className="page-stack">
        <PartnerAccessHeading />
        <div className="status-panel danger" role="status">
          <strong>Configuração indisponível</strong>
          <p>Não foi possível carregar o acesso de parceiro agora. Tente novamente.</p>
        </div>
      </section>
    )
  }

  const { config, pendingApprovalsNote } = data
  const domains = Object.entries(config.domains)

  return (
    <section className="page-stack">
      <PartnerAccessHeading />

      <div className="status-panel" role="status" aria-label="Resumo da configuração">
        <strong>Configuração atual</strong>
        <dl className="api-card-meta">
          <dt>Controle de acesso</dt>
          <dd>{enabledLabel(config.access.enabled)}</dd>
          <dt>Modo de fallback</dt>
          <dd>{config.access.fallbackMode}</dd>
          <dt>Aprovação</dt>
          <dd>{enabledLabel(config.approval.enabled)}</dd>
          <dt>Aprovador padrão</dt>
          <dd>{config.approval.defaultApproverLabel}</dd>
        </dl>
      </div>

      {domains.length === 0 ? (
        <div className="status-panel warning" role="status">
          <strong>Nenhum domínio configurado</strong>
          <p>
            Sem domínios na matriz, o catálogo aplica o modo de fallback
            (<code>{config.access.fallbackMode}</code>) para todos os parceiros.
          </p>
        </div>
      ) : (
        <div className="catalog-grid">
          {domains.map(([domain, rule]) => (
            <article className="api-card" key={domain}>
              <h2>{domain}</h2>
              <p>{rule.label}</p>
              <div className="tag-row">
                <span className="tag">{rule.group}</span>
                <span className="tag">{enabledLabel(rule.enabled)}</span>
              </div>
              <dl className="api-card-meta">
                <dt>API products</dt>
                <dd>{rule.apiProducts.length > 0 ? rule.apiProducts.join(', ') : '—'}</dd>
                <dt>API slugs</dt>
                <dd>{rule.apiSlugs.length > 0 ? rule.apiSlugs.join(', ') : '—'}</dd>
              </dl>
            </article>
          ))}
        </div>
      )}

      <p className="form-success" role="note">
        {pendingApprovalsNote}
      </p>

      <article className="status-panel" role="group" aria-label="Editar matriz de parceiros">
        <strong>Editar matriz</strong>
        <p>
          A configuração é validada e persistida (Cloud SQL) no backend. JSON
          inválido ou fora do schema volta com a mensagem de erro.
        </p>
        <PartnerAccessEditor initialConfig={config} />
      </article>
    </section>
  )
}

export default function AdminPartnerAccessPage() {
  return (
    <RequireAccess adminOnly>
      <AdminPartnerAccessContent />
    </RequireAccess>
  )
}
