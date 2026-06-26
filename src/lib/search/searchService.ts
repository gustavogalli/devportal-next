import 'server-only'
import type { CurrentUser } from '@/lib/auth'
import { listCatalog } from '@/lib/catalogService'
import { listPublishedContent, type ContentItem, type ContentType } from '@/lib/content/store'
import {
  scoreFields,
  tokenize,
  type SearchFacet,
  type SearchKind,
  type SearchResponse,
  type SearchResult,
} from './ranking'

// Bloco 4 (busca avançada) — busca full-text unificada sobre o conteúdo publicado
// (docs/blog/faq/páginas, sempre público) + as APIs do catálogo (apenas para
// usuários autenticados — respeita o partner-access, nunca expõe item restrito a
// anônimo). Ranking via ranking.ts (puro). Facetas por tipo e por categoria.

const MAX_RESULTS = 50

// Tipos de conteúdo indexados (todos têm destino navegável conhecido).
const INDEXED_CONTENT_TYPES: readonly ContentType[] = ['doc', 'post', 'faq', 'page']

/**
 * Destino navegável de um item de conteúdo publicado. `page` só tem rota
 * conhecida para o slug 'contact' (não há mount /pages/[slug] ainda) — demais
 * páginas genéricas ficam fora da busca até existir esse mount.
 */
function contentUrl(item: ContentItem): string | null {
  switch (item.type) {
    case 'doc':
      return `/docs/${item.slug}`
    case 'post':
      return `/blog/${item.slug}`
    case 'faq':
      return '/faq'
    case 'page':
      return item.slug === 'contact' ? '/contact' : null
    default:
      return null
  }
}

/**
 * Aceita apenas caminhos internos do portal: começa com '/' e não com '//'
 * (barra a forma protocol-relative `//host` e qualquer esquema tipo
 * `javascript:`/`data:`). Defesa contra href hostil vindo de dado do store
 * (ex.: alias do catálogo) antes de virar `<Link href>`, independente da origem.
 */
function isInternalPath(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//')
}

export type SearchInput = {
  q: string
  user: CurrentUser | null
  kind?: SearchKind | null
  category?: string | null
}

export async function searchPortal(input: SearchInput): Promise<SearchResponse> {
  const query = input.q.trim()
  const tokens = tokenize(query)
  if (tokens.length === 0) {
    return { query, total: 0, results: [], facets: { kinds: [], categories: [] } }
  }

  const candidates: SearchResult[] = []

  // 1) Conteúdo publicado (sempre, é público). Cada tipo falha-soft → [].
  const contentLists = await Promise.all(
    INDEXED_CONTENT_TYPES.map((type) =>
      listPublishedContent(type).catch(() => [] as ContentItem[]),
    ),
  )
  for (const list of contentLists) {
    for (const item of list) {
      const url = contentUrl(item)
      if (!url || !isInternalPath(url)) continue
      const score = scoreFields(tokens, {
        title: item.title,
        summary: item.summary,
        body: item.bodyMarkdown,
      })
      if (score <= 0) continue
      candidates.push({
        kind: item.type as SearchKind,
        id: item.id,
        title: item.title,
        summary: item.summary,
        url,
        categories: [],
        score,
        updatedAt: item.updatedAt,
      })
    }
  }

  // 2) APIs do catálogo — só com usuário (acesso resolvido por partner-access).
  if (input.user) {
    let items: Awaited<ReturnType<typeof listCatalog>>['items'] = []
    try {
      items = (await listCatalog(input.user)).items
    } catch {
      items = []
    }
    for (const item of items) {
      if (!isInternalPath(item.alias)) continue
      const score = scoreFields(tokens, {
        title: item.title,
        summary: item.summary,
        categories: item.categories,
      })
      if (score <= 0) continue
      candidates.push({
        kind: 'api',
        id: item.id,
        title: item.title,
        summary: item.summary,
        url: item.alias,
        categories: item.categories,
        score,
        updatedAt: item.updatedAt,
      })
    }
  }

  // 3) Facetas sobre TODOS os candidatos que casam a query (independente dos
  //    filtros de faceta ativos) — o usuário vê as contagens disponíveis e nunca
  //    fica com uma faceta presa zerando o restante.
  const facets = {
    kinds: countFacet(candidates.map((c) => c.kind)),
    categories: countFacet(candidates.flatMap((c) => c.categories)),
  }

  // 4) Aplica os filtros de faceta selecionados aos resultados.
  let results = candidates
  if (input.kind) {
    const k = input.kind
    results = results.filter((r) => r.kind === k)
  }
  if (input.category) {
    const cat = input.category.toLowerCase()
    results = results.filter((r) => r.categories.some((c) => c.toLowerCase() === cat))
  }

  // 5) Ordena por score desc, depois mais recente.
  results = [...results].sort(
    (a, b) => b.score - a.score || cmpDateDesc(a.updatedAt, b.updatedAt),
  )

  return {
    query,
    total: results.length,
    results: results.slice(0, MAX_RESULTS),
    facets,
  }
}

function countFacet(values: string[]): SearchFacet[] {
  const map = new Map<string, number>()
  for (const value of values) {
    if (!value || !value.trim()) continue
    map.set(value, (map.get(value) ?? 0) + 1)
  }
  return [...map.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
}

function cmpDateDesc(a: string, b: string): number {
  // ISO 8601 ordena lexicalmente igual a cronologicamente; mais recente primeiro.
  return a < b ? 1 : a > b ? -1 : 0
}
