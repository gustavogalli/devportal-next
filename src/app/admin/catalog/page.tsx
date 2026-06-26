import Link from 'next/link'
import { bffJson } from '@/lib/bffClient'
import type { AdminCatalogItem } from '@/lib/adminService'
import { RequireAccess } from '@/components/RequireAccess'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Catálogo' }

// Phase 3 Wave 12 batch 4 (re)entregue 2026-06-19 — Admin catalog
// (/admin/catalog). Lista TODOS os API Docs (publicados + rascunhos), ao
// contrário do catálogo público. default = <RequireAccess adminOnly>;
// AdminCatalogContent (named) testado direto.
//
// Defesa tri-state (precedente PARTNER-ACCESS-UNDEFINED): isPublished é
// boolean | null — `true` → Publicado, `false` → Rascunho, `null` →
// Desconhecido. Nunca tratar null como false (esconderia drift do contrato).

export const dynamic = 'force-dynamic'

function CatalogHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Catálogo de APIs</h1>
      <p>Todos os API Docs do portal, incluindo rascunhos não publicados.</p>
      <Link className="button primary" href="/admin/catalog/new">
        Novo API Doc
      </Link>
    </div>
  )
}

/** Tri-state explícito: true → Publicado · false → Rascunho · null → Desconhecido. */
function publishedLabel(isPublished: boolean | null): string {
  if (isPublished === true) return 'Publicado'
  if (isPublished === false) return 'Rascunho'
  return 'Desconhecido'
}

export async function AdminCatalogContent() {
  let items: AdminCatalogItem[]
  try {
    const data = await bffJson<{ items: AdminCatalogItem[] }>(
      '/api/portal/admin/catalog',
    )
    items = data.items
  } catch {
    return (
      <section className="page-stack">
        <CatalogHeading />
        <div className="status-panel danger" role="status">
          <strong>Catálogo indisponível</strong>
          <p>Não foi possível carregar o catálogo admin agora. Tente novamente.</p>
        </div>
      </section>
    )
  }

  if (items.length === 0) {
    return (
      <section className="page-stack">
        <CatalogHeading />
        <div className="status-panel" role="status">
          <strong>Nenhuma API no catálogo ainda</strong>
          <p>Quando houver API Docs publicados ou em rascunho, eles aparecem aqui.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <CatalogHeading />

      <div className="catalog-grid">
        {items.map((item) => (
          <article className="api-card" key={item.id}>
            <h2>{item.title}</h2>
            <p>{item.summary}</p>
            <div className="tag-row">
              <span className="tag">{publishedLabel(item.isPublished)}</span>
              <span className="tag">
                {item.hasSpec ? 'Spec OpenAPI' : 'Sem spec'}
              </span>
            </div>
            <dl className="api-card-meta">
              <dt>Slug</dt>
              <dd>{item.slug}</dd>
              <dt>API products</dt>
              <dd>
                {item.apiProducts.length > 0
                  ? item.apiProducts.join(', ')
                  : '—'}
              </dd>
            </dl>
            <Link className="inline-link" href={`/admin/catalog/${encodeURIComponent(item.id)}/edit`}>
              Editar
            </Link>
          </article>
        ))}
      </div>
    </section>
  )
}

export default function AdminCatalogPage() {
  return (
    <RequireAccess adminOnly>
      <AdminCatalogContent />
    </RequireAccess>
  )
}
