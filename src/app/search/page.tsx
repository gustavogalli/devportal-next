import type { Metadata } from 'next'
import Link from 'next/link'
import { bffJson } from '@/lib/bffClient'
import { SearchBox } from '@/components/SearchBox'
import {
  buildSearchHref,
  isValidSearchKind,
  SEARCH_KIND_LABELS,
  type SearchKind,
  type SearchResponse,
} from '@/lib/search/ranking'

// Bloco 4 (busca avançada) — página /search. Server Component dirigido por
// searchParams (q/kind/category) → busca via BFF público (allowUnauthenticated).
// Facetas e box são links/forms GET nativos: a navegação por filtros não exige JS.

export const metadata: Metadata = { title: 'Busca' }
export const dynamic = 'force-dynamic'

type SearchPageProps = {
  searchParams: Promise<{ q?: string; kind?: string; category?: string }>
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams
  const q = (params.q ?? '').trim()
  const kind = isValidSearchKind(params.kind) ? params.kind : null
  const category = params.category?.trim() || null
  return <SearchContent q={q} kind={kind} category={category} />
}

export async function SearchContent({
  q,
  kind,
  category,
}: {
  q: string
  kind: SearchKind | null
  category: string | null
}) {
  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Portal</span>
        <h1>Busca</h1>
        <p>Encontre APIs, documentação, posts e perguntas frequentes.</p>
      </div>
      <SearchBox q={q} />
      {q ? await renderResults(q, kind, category) : (
        <p className="search-hint">Digite um termo acima para buscar no portal.</p>
      )}
    </section>
  )
}

async function renderResults(q: string, kind: SearchKind | null, category: string | null) {
  let data: SearchResponse
  try {
    const sp = new URLSearchParams({ q })
    if (kind) sp.set('kind', kind)
    if (category) sp.set('category', category)
    data = await bffJson<SearchResponse>(`/api/portal/search?${sp.toString()}`, {
      allowUnauthenticated: true,
    })
  } catch {
    return (
      <div className="status-panel danger" role="status">
        <strong>Busca indisponível</strong>
        <p>Não foi possível buscar agora. Tente novamente.</p>
      </div>
    )
  }

  if (data.total === 0) {
    return (
      <div className="search-empty">
        <p>
          Nenhum resultado para <strong>{q}</strong>.
        </p>
        {(kind || category) && (
          <Link href={buildSearchHref({ q })} className="catalog-clear">
            Limpar filtros
          </Link>
        )}
      </div>
    )
  }

  return (
    <div className="search-layout">
      <aside className="search-facets" aria-label="Filtros da busca">
        {data.facets.kinds.length > 0 && (
          <div className="search-facet-group">
            <h2>Tipo</h2>
            <ul>
              {data.facets.kinds.map((f) => {
                const active = kind === f.value
                return (
                  <li key={f.value}>
                    <Link
                      href={buildSearchHref({ q, kind: active ? null : f.value, category })}
                      className={`facet-link${active ? ' active' : ''}`}
                      aria-pressed={active}
                    >
                      {SEARCH_KIND_LABELS[f.value as SearchKind] ?? f.value} ({f.count})
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        {data.facets.categories.length > 0 && (
          <div className="search-facet-group">
            <h2>Categoria</h2>
            <ul>
              {data.facets.categories.map((f) => {
                const active = category === f.value
                return (
                  <li key={f.value}>
                    <Link
                      href={buildSearchHref({ q, kind, category: active ? null : f.value })}
                      className={`facet-link${active ? ' active' : ''}`}
                      aria-pressed={active}
                    >
                      {f.value} ({f.count})
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        {(kind || category) && (
          <Link href={buildSearchHref({ q })} className="catalog-clear">
            Limpar filtros
          </Link>
        )}
      </aside>

      <div className="search-results">
        <p className="search-count">
          {data.total} resultado{data.total === 1 ? '' : 's'}
        </p>
        <ul className="search-result-list">
          {data.results.map((r) => (
            <li key={`${r.kind}:${r.id}`} className="search-result-card">
              <span className="search-kind-badge">{SEARCH_KIND_LABELS[r.kind]}</span>
              <Link href={r.url} className="search-result-title">
                {r.title}
              </Link>
              {r.summary && <p className="search-result-summary">{r.summary}</p>}
              {r.categories.length > 0 && (
                <p className="search-result-cats">{r.categories.join(' · ')}</p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
