import type { Metadata } from 'next'
import Link from 'next/link'
import { bffJson } from '@/lib/bffClient'
import type { WorkspaceResponse } from '@/lib/workspaceService'
import { routePaths } from '@/lib/routePaths'

export const metadata: Metadata = {
  title: 'Painel',
  description: 'Resumo do seu workspace no Portal do Desenvolvedor DASA: catálogo, apps e credenciais.',
}

// Phase 3 Wave 12 batch 3 entregue 2026-06-19 — Dashboard (/dashboard).
// Async Server Component → bffJson('/api/portal/workspace', { allowUnauthenticated }).
// Resumo do workspace do parceiro: contagem do catálogo, apps, último app e o
// estado do partner-access (tri-state).
//
// Defesas portadas dos reviews adversariais anteriores:
// - APPCOUNT-0 (Wave 12.4): contagens são números — renderizar SEMPRE o valor
//   (inclusive 0). Nunca `count ? X : Y` (esconderia o zero).
// - PARTNER-ACCESS-UNDEFINED (Wave 12.4): tri-state explícito (=== true /
//   === false / desconhecida) — não confundir `undefined` com `false`.

export const dynamic = 'force-dynamic'

function DashboardHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Workspace</span>
      <h1>Seu painel</h1>
      <p>
        Resumo do seu acesso no Portal: APIs liberadas, aplicações registradas no
        Apigee e o estado do controle de acesso por parceiro.
      </p>
    </div>
  )
}

/** Tri-state: true → ativa · false → desativada · undefined → desconhecida. */
function accessStateLabel(enabled: boolean | undefined): string {
  if (enabled === true) return 'ativa'
  if (enabled === false) return 'desativada'
  return 'desconhecida'
}

export default async function DashboardPage() {
  let data: WorkspaceResponse | null = null
  try {
    data = await bffJson<WorkspaceResponse | null>('/api/portal/workspace', {
      allowUnauthenticated: true,
    })
  } catch {
    return (
      <section className="page-stack">
        <DashboardHeading />
        <div className="status-panel danger" role="status">
          <strong>Painel indisponível</strong>
          <p>
            Não foi possível carregar seu workspace agora. Tente novamente em
            instantes.
          </p>
        </div>
      </section>
    )
  }

  if (!data) {
    return (
      <section className="page-stack">
        <DashboardHeading />
        <div className="status-panel" role="status">
          <strong>Entre para ver seu painel</strong>
          <p>Faça login para ver suas APIs liberadas, apps e credenciais.</p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  const { catalogCount, appCount, latestApp, partnerAccess } = data
  const accessEnabled = partnerAccess?.enabled

  return (
    <section className="page-stack">
      <DashboardHeading />

      <div className="feature-strip">
        <article className="feature-card">
          <h2>{catalogCount}</h2>
          <p>APIs liberadas no catálogo</p>
          <Link className="inline-link" href={routePaths.apis}>
            Ver catálogo →
          </Link>
        </article>

        <article className="feature-card">
          <h2>{appCount}</h2>
          <p>Aplicações registradas</p>
          <Link className="inline-link" href={routePaths.apps}>
            Gerenciar apps →
          </Link>
        </article>

        <article className="feature-card">
          <h2>{latestApp ? latestApp.name || latestApp.id : '—'}</h2>
          <p>{latestApp ? 'Último app atualizado' : 'Nenhum app ainda'}</p>
          {latestApp && (
            <Link
              className="inline-link"
              href={`${routePaths.apps}/${encodeURIComponent(latestApp.name || latestApp.id)}`}
            >
              Abrir detalhe →
            </Link>
          )}
        </article>
      </div>

      <div className="status-panel" role="status" aria-label="Controle de acesso por parceiro">
        <strong>Controle de acesso: {accessStateLabel(accessEnabled)}</strong>
        <dl className="api-card-meta">
          <dt>Domínio</dt>
          <dd>{partnerAccess?.domain || '—'}</dd>
          <dt>Grupo</dt>
          <dd>{partnerAccess?.group || '—'}</dd>
          <dt>Modo de fallback</dt>
          <dd>{partnerAccess?.fallbackMode || '—'}</dd>
        </dl>
        {partnerAccess?.message && <p>{partnerAccess.message}</p>}
      </div>
    </section>
  )
}
