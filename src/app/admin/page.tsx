import Link from 'next/link'
import { bffJson } from '@/lib/bffClient'
import type { AdminOverviewResponse } from '@/lib/adminService'
import { RequireAccess } from '@/components/RequireAccess'
import { routePaths } from '@/lib/routePaths'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Visão geral' }

// Phase 3 Wave 12 batch 4 (re)entregue 2026-06-19 — Admin overview (/admin).
// default export = <RequireAccess adminOnly>; AdminOverviewContent (named) é
// testado direto. bffJson admin-gated: sem allowUnauthenticated → throw em
// 401/403 → estado de erro (defense-in-depth com o RequireAccess).
//
// Defesa APPCOUNT-0/metric-0: métricas são números — renderizar SEMPRE o
// valor (inclusive 0). Nunca `metric ? X : Y` (esconderia o zero).

export const dynamic = 'force-dynamic'

function AdminHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Visão geral</h1>
      <p>
        Métricas do catálogo e dos API products, e atalhos para a gestão de
        catálogo e do controle de acesso por parceiro.
      </p>
    </div>
  )
}

export async function AdminOverviewContent() {
  let data: AdminOverviewResponse
  try {
    data = await bffJson<AdminOverviewResponse>('/api/portal/admin/overview')
  } catch {
    return (
      <section className="page-stack">
        <AdminHeading />
        <div className="status-panel danger" role="status">
          <strong>Painel administrativo indisponível</strong>
          <p>
            Não foi possível carregar a visão geral agora. Verifique seu acesso
            de administrador e tente novamente.
          </p>
        </div>
      </section>
    )
  }

  const { metrics } = data

  return (
    <section className="page-stack">
      <AdminHeading />

      <div className="feature-strip">
        <article className="feature-card">
          <h2>{metrics.apiDocsTotal}</h2>
          <p>APIs documentadas no catálogo</p>
        </article>
        <article className="feature-card">
          <h2>{metrics.productsTotal}</h2>
          <p>API products no Apigee</p>
        </article>
        <article className="feature-card">
          <h2>{metrics.publicProductsTotal}</h2>
          <p>Products de self-service</p>
        </article>
      </div>

      <div className="status-panel" role="status">
        <strong>Gestão</strong>
        <p>Administre o catálogo de APIs e a matriz de acesso por parceiro.</p>
        <div className="button-row">
          <Link className="button primary" href={routePaths.admin + '/catalog'}>
            Catálogo de APIs
          </Link>
          <Link
            className="button ghost"
            href={routePaths.admin + '/partner-access'}
          >
            Acesso de parceiro
          </Link>
          <Link className="button ghost" href={routePaths.adminUsers}>
            Pessoas
          </Link>
          <Link className="button ghost" href={routePaths.adminContent}>
            Conteúdo
          </Link>
          <Link className="button ghost" href={routePaths.adminTaxonomy}>
            Taxonomia
          </Link>
          <Link className="button ghost" href={routePaths.adminRoles}>
            Papéis
          </Link>
          <Link className="button ghost" href={routePaths.adminExtend}>
            Extensões
          </Link>
        </div>
      </div>

      <p className="form-success" role="note">
        {data.partnerAccessNote}
      </p>
    </section>
  )
}

export default function AdminPage() {
  return (
    <RequireAccess adminOnly>
      <AdminOverviewContent />
    </RequireAccess>
  )
}
