'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { CatalogItem } from '@/lib/catalogService'

// Busca/filtro client-side do catálogo (Front-4 + F2.3). A página /apis (Server
// Component) carrega os itens via BFF e delega aqui a filtragem por texto
// (nome/resumo/categoria/product) e por facetas **categoria** e **product**
// (chips), combinadas como interseção (AND). Filtros expostos do catálogo rico.

function matchesQuery(item: CatalogItem, query: string): boolean {
  if (!query) return true
  const needle = query.toLowerCase()
  return (
    item.title.toLowerCase().includes(needle) ||
    (item.summary ?? '').toLowerCase().includes(needle) ||
    item.categories.some((c) => c.toLowerCase().includes(needle)) ||
    item.apiProducts.some((p) => p.toLowerCase().includes(needle))
  )
}

function uniqueSorted(items: CatalogItem[], pick: (item: CatalogItem) => string[]): string[] {
  const set = new Set<string>()
  for (const item of items) for (const v of pick(item)) set.add(v)
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

export function CatalogBrowser({ items }: { items: CatalogItem[] }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [product, setProduct] = useState<string | null>(null)

  const categories = useMemo(() => uniqueSorted(items, (i) => i.categories), [items])
  const products = useMemo(() => uniqueSorted(items, (i) => i.apiProducts), [items])

  const filtered = useMemo(
    () =>
      items.filter(
        (item) =>
          matchesQuery(item, query) &&
          (category === null || item.categories.includes(category)) &&
          (product === null || item.apiProducts.includes(product)),
      ),
    [items, query, category, product],
  )

  const hasActiveFilter = query !== '' || category !== null || product !== null
  const clearFilters = (): void => {
    setQuery('')
    setCategory(null)
    setProduct(null)
  }

  return (
    <div className="catalog-browser">
      <div className="catalog-toolbar">
        <div className="field catalog-search">
          <label htmlFor="catalog-search" className="sr-only">
            Buscar APIs
          </label>
          <input
            id="catalog-search"
            type="search"
            placeholder="Buscar por nome, categoria ou product…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {categories.length > 0 ? (
          <div className="catalog-filters" role="group" aria-label="Filtrar por categoria">
            <button
              type="button"
              className={`chip${category === null ? ' active' : ''}`}
              aria-pressed={category === null}
              onClick={() => setCategory(null)}
            >
              Todas
            </button>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip${category === c ? ' active' : ''}`}
                aria-pressed={category === c}
                onClick={() => setCategory(category === c ? null : c)}
              >
                {c}
              </button>
            ))}
          </div>
        ) : null}

        {products.length > 0 ? (
          <div className="catalog-filters" role="group" aria-label="Filtrar por product">
            <button
              type="button"
              className={`chip${product === null ? ' active' : ''}`}
              aria-pressed={product === null}
              onClick={() => setProduct(null)}
            >
              Todos
            </button>
            {products.map((p) => (
              <button
                key={p}
                type="button"
                className={`chip${product === p ? ' active' : ''}`}
                aria-pressed={product === p}
                onClick={() => setProduct(product === p ? null : p)}
              >
                {p}
              </button>
            ))}
          </div>
        ) : null}

        {hasActiveFilter ? (
          <button type="button" className="inline-link catalog-clear" onClick={clearFilters}>
            Limpar filtros
          </button>
        ) : null}
      </div>

      <p className="catalog-count" role="status">
        {filtered.length} de {items.length} APIs
      </p>

      {filtered.length === 0 ? (
        <div className="status-panel" role="status">
          <strong>Nenhuma API corresponde ao filtro</strong>
          <p>Ajuste a busca ou os filtros de categoria e product selecionados.</p>
        </div>
      ) : (
        <div className="catalog-grid">
          {filtered.map((item) => (
            <article className="api-card" key={item.id}>
              <h2>{item.title}</h2>
              <p>{item.summary || 'Sem resumo publicado.'}</p>

              {item.categories.length > 0 && (
                <div className="tag-row" aria-label="Categorias">
                  {item.categories.map((cat) => (
                    <span className="tag" key={cat}>
                      {cat}
                    </span>
                  ))}
                </div>
              )}

              <dl className="api-card-meta">
                <dt>Products</dt>
                <dd>
                  {item.apiProducts.length > 0
                    ? item.apiProducts.join(', ')
                    : 'Sem product publicado'}
                </dd>
              </dl>

              <Link className="button ghost" href={`/${item.slug}`}>
                Ver detalhes de {item.title}
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
