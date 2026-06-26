import type { Metadata } from 'next'
import Link from 'next/link'
import { bffJson, BffApiError } from '@/lib/bffClient'
import type { AppsResponse } from '@/lib/appsService'
import type { ProductsResponse } from '@/lib/productsService'
import { routePaths } from '@/lib/routePaths'
import { AppCreateForm } from '@/components/AppCreateForm'

export const metadata: Metadata = {
  title: 'Meus apps',
  description: 'Gerencie suas aplicações e credenciais no Portal do Desenvolvedor DASA.',
}

// Apps (/apps) — Async Server Component.
// Busca as developer apps do parceiro (GET /api/portal/apps) e os produtos
// disponíveis para seleção (GET /api/portal/products, graceful → []).
//
// Defesas portadas dos reviews adversariais anteriores:
// - APPS-LINK-FALLBACK (Wave 12.4): link de detalhe usa `name || id`; se ambos
//   ausentes, NÃO renderiza link (evita href quebrado).
// - developer-not-registered precedence (Wave 12.4): 404 do BFF (developer
//   ainda não registrado no Apigee) tem estado próprio, distinto de erro 5xx.
//
// O formulário de criação de app está implementado em AppCreateForm (F1.1).

export const dynamic = 'force-dynamic'

function AppsHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Workspace</span>
      <h1>Suas aplicações</h1>
      <p>
        Developer apps registradas no Apigee. Cada app guarda suas credenciais
        (consumer key/secret) e os products vinculados.
      </p>
    </div>
  )
}

/** Busca os produtos disponíveis para seleção no formulário de criação. */
async function fetchAvailableProducts(): Promise<{ id: string; label: string }[]> {
  try {
    const res = await bffJson<ProductsResponse>('/api/portal/products', {
      allowUnauthenticated: true,
    })
    return (res?.items ?? []).map((p) => ({ id: p.id, label: p.label }))
  } catch {
    // Graceful degradation: 404 (developer não registrado) ou erro de upstream
    // → lista vazia; o formulário exibirá aviso de ausência de produtos.
    return []
  }
}

export default async function AppsPage() {
  // Apps e products são independentes — dispara os dois em paralelo (allSettled)
  // para remover 1 RTT do Apigee no happy path. products é graceful (try/catch
  // interno → []) e só é consumido quando há apps; nos estados de erro/404/login
  // o resultado é descartado.
  const [appsResult, productsResult] = await Promise.allSettled([
    bffJson<AppsResponse | null>('/api/portal/apps', { allowUnauthenticated: true }),
    fetchAvailableProducts(),
  ])

  if (appsResult.status === 'rejected') {
    const err = appsResult.reason
    // developer-not-registered: 404 do BFF tem estado próprio (não é erro 5xx).
    if (err instanceof BffApiError && err.status === 404) {
      return (
        <section className="page-stack">
          <AppsHeading />
          <div className="status-panel warning" role="status">
            <strong>Complete seu cadastro de parceiro</strong>
            <p>
              Seu usuário ainda não está registrado como developer no Apigee.
              Conclua o cadastro do parceiro para criar apps e credenciais.
            </p>
          </div>
        </section>
      )
    }
    return (
      <section className="page-stack">
        <AppsHeading />
        <div className="status-panel danger" role="status">
          <strong>Aplicações indisponíveis</strong>
          <p>
            Não foi possível carregar suas aplicações agora. Tente novamente em
            instantes.
          </p>
        </div>
      </section>
    )
  }

  const data = appsResult.value
  if (!data) {
    return (
      <section className="page-stack">
        <AppsHeading />
        <div className="status-panel" role="status">
          <strong>Entre para ver suas aplicações</strong>
          <p>Faça login para gerenciar seus apps e credenciais.</p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  const { items } = data
  const availableProducts = productsResult.status === 'fulfilled' ? productsResult.value : []

  if (items.length === 0) {
    return (
      <section className="page-stack">
        <AppsHeading />
        <div className="status-panel" role="status">
          <strong>Nenhuma aplicação ainda</strong>
          <p>
            Crie sua primeira aplicação para gerar credenciais e consumir as APIs
            liberadas.
          </p>
        </div>
        <AppCreateForm availableProducts={availableProducts} />
      </section>
    )
  }

  return (
    <section className="page-stack">
      <AppsHeading />
      <AppCreateForm availableProducts={availableProducts} />
      <div className="catalog-grid">
        {items.map((app) => {
          // APPS-LINK-FALLBACK: name OU id (ambos podem vir vazios do Apigee).
          const target = app.name || app.id
          return (
            <article className="api-card" key={app.id || app.name}>
              <h2>{app.name || app.id || 'App sem nome'}</h2>

              <dl className="api-card-meta">
                <dt>Status</dt>
                <dd>{app.status || '—'}</dd>
                <dt>Credenciais</dt>
                <dd>{app.credentials.length}</dd>
                <dt>Criado em</dt>
                <dd>{app.createdAt || '—'}</dd>
              </dl>

              {target ? (
                <Link
                  className="inline-link"
                  href={`${routePaths.apps}/${encodeURIComponent(target)}`}
                >
                  Ver detalhes →
                </Link>
              ) : (
                <span className="inline-link" aria-disabled="true">
                  Detalhe indisponível (app sem identificador)
                </span>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
