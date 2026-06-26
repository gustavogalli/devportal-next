import type { Metadata } from 'next'
import Link from 'next/link'
import { bffJson } from '@/lib/bffClient'
import type { CatalogResponse } from '@/lib/catalogService'
import { routePaths } from '@/lib/routePaths'
import { CatalogBrowser } from '@/components/CatalogBrowser'

// Catalog list (/apis). Async Server Component: busca o catálogo via Node BFF
// (/api/portal/catalog) com `allowUnauthenticated` (a rota exige login → 401 →
// bffJson devolve null em vez de estourar). Visibilidade respeita
// domínio/grupo/contrato no backend. A lista (busca por texto + filtro por
// categoria, client-side) fica no CatalogBrowser.

export const dynamic = 'force-dynamic'

// Segunda página pública de mais alto tráfego — sem metadata própria o título
// herdava o genérico do root layout, idêntico ao da home.
export const metadata: Metadata = {
  title: 'Catálogo de APIs',
  description:
    'Catálogo de APIs DASA publicadas no Apigee HML — filtre por categoria e explore specs OpenAPI.',
}

function CatalogHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Catálogo</span>
      <h1>Catálogo de APIs</h1>
      <p>
        APIs HML publicadas no Apigee, carregadas pelo Node BFF. A visibilidade
        respeita o domínio, o grupo e o contrato da sua conta.
      </p>
    </div>
  )
}

export default async function ApisPage() {
  let data: CatalogResponse | null = null
  try {
    data = await bffJson<CatalogResponse | null>('/api/portal/catalog', {
      allowUnauthenticated: true,
    })
  } catch {
    return (
      <section className="page-stack">
        <CatalogHeading />
        <div className="status-panel danger" role="status">
          <strong>Catálogo indisponível</strong>
          <p>
            Não foi possível carregar o catálogo agora. Tente novamente em
            instantes.
          </p>
        </div>
      </section>
    )
  }

  if (!data) {
    return (
      <section className="page-stack">
        <CatalogHeading />
        <div className="status-panel" role="status">
          <strong>Entre para ver o catálogo</strong>
          <p>
            Faça login para visualizar as APIs liberadas para o domínio e o
            grupo da sua conta.
          </p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  const { items } = data

  if (items.length === 0) {
    return (
      <section className="page-stack">
        <CatalogHeading />
        <div className="status-panel warning" role="status">
          <strong>Nenhuma API</strong>
          <p>
            Confirme se o domínio/grupo da sua conta já possui APIs contratadas
            liberadas.
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <CatalogHeading />
      <CatalogBrowser items={items} />
    </section>
  )
}
