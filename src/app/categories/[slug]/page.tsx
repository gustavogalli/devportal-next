import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bffJson } from '@/lib/bffClient'
import type { CatalogResponse } from '@/lib/catalogService'
import { getTaxonomyTermBySlug, listTaxonomyTerms } from '@/lib/taxonomy/store'

// Bloco 2 (taxonomia) — página pública de um termo. Mostra o termo, seus
// subtermos e as APIs do catálogo cuja `categories` casa pelo nome do termo
// (conexão sem migrar api_docs). O catálogo respeita o acesso do usuário no BFF.

export const dynamic = 'force-dynamic'

const SLUG_RE = /^[a-z0-9-]{1,191}$/

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  if (!SLUG_RE.test(slug)) return { title: 'Categoria não encontrada' }
  const term = await getTaxonomyTermBySlug(slug)
  return { title: term ? `Categoria: ${term.name}` : 'Categoria não encontrada' }
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!SLUG_RE.test(slug)) notFound()

  const term = await getTaxonomyTermBySlug(slug)
  if (!term) notFound()

  // Subtermos diretos.
  const children = (await listTaxonomyTerms(term.vocabularyId)).filter(
    (t) => t.parentId === term.id,
  )

  // APIs do catálogo nessa categoria (match por nome). Catálogo é gated por acesso
  // no BFF → null/erro = sem listar (mostra o termo e subtermos mesmo assim).
  let catalogItems: CatalogResponse['items'] = []
  let catalogUnavailable = false
  try {
    const data = await bffJson<CatalogResponse | null>('/api/portal/catalog', {
      allowUnauthenticated: true,
    })
    if (data) {
      const wanted = term.name.toLowerCase()
      catalogItems = data.items.filter((it) =>
        it.categories.some((c) => c.toLowerCase() === wanted),
      )
    } else {
      catalogUnavailable = true
    }
  } catch {
    catalogUnavailable = true
  }

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">
          <Link href="/categories">Categorias</Link>
        </span>
        <h1>{term.name}</h1>
        {term.description ? <p>{term.description}</p> : null}
      </div>

      {children.length > 0 ? (
        <article className="api-card">
          <h2>Subcategorias</h2>
          <ul className="taxonomy-tree">
            {children.map((c) => (
              <li key={c.id} className="taxonomy-term">
                <Link href={`/categories/${encodeURIComponent(c.slug)}`}>{c.name}</Link>
              </li>
            ))}
          </ul>
        </article>
      ) : null}

      <article className="api-card">
        <h2>APIs nesta categoria</h2>
        {catalogUnavailable ? (
          <p className="muted">
            Faça login para ver as APIs liberadas para a sua conta nesta categoria.
          </p>
        ) : catalogItems.length === 0 ? (
          <p className="muted">Nenhuma API publicada nesta categoria por enquanto.</p>
        ) : (
          <ul className="catalog-grid">
            {catalogItems.map((item) => (
              <li key={item.id} className="api-card">
                <h3>
                  <Link href={item.alias}>{item.title}</Link>
                </h3>
                {item.summary ? <p>{item.summary}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </article>
    </section>
  )
}
