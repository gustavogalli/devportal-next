// Bloco 4 (busca avançada) — primitivos puros de normalização/ranking e tipos da
// busca. SEM dependências de servidor (compartilhado entre o serviço de busca
// server-side e a UI). Mesma filosofia de tree.ts/labels.ts/permissions.ts:
// só tipos + funções puras, importável por client e server.

export type SearchKind = 'api' | 'doc' | 'post' | 'faq' | 'page'

export const SEARCH_KINDS: readonly SearchKind[] = ['api', 'doc', 'post', 'faq', 'page']

export const SEARCH_KIND_LABELS: Record<SearchKind, string> = {
  api: 'API',
  doc: 'Documentação',
  post: 'Blog',
  faq: 'FAQ',
  page: 'Página',
}

export function isValidSearchKind(value: unknown): value is SearchKind {
  return typeof value === 'string' && (SEARCH_KINDS as readonly string[]).includes(value)
}

/** Um resultado da busca, agnóstico de fonte (API do catálogo ou conteúdo). */
export type SearchResult = {
  kind: SearchKind
  id: string
  title: string
  summary: string
  /** Destino navegável do resultado no portal. */
  url: string
  categories: string[]
  score: number
  updatedAt: string
}

/** Contagem de uma faceta (um valor possível de filtro + quantos casam). */
export type SearchFacet = { value: string; count: number }

export type SearchResponse = {
  query: string
  total: number
  results: SearchResult[]
  facets: { kinds: SearchFacet[]; categories: SearchFacet[] }
}

/**
 * Normaliza texto para casamento: minúsculas + remove diacríticos (acentos) +
 * colapsa qualquer não-alfanumérico em espaço. "Autenticação OAuth2" →
 * "autenticacao oauth2". Determinístico e idempotente.
 */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Quebra a entrada em tokens normalizados (ignora tokens de 1 caractere). */
export function tokenize(input: string): string[] {
  const norm = normalizeText(input)
  if (!norm) return []
  return norm.split(' ').filter((t) => t.length >= 2)
}

// Pesos por campo: o título domina; categorias e resumo intermediários; corpo baixo.
const FIELD_WEIGHTS = { title: 8, categories: 4, summary: 3, body: 1 } as const

// Limite de ocorrências contadas por campo — evita que um corpo gigante com a
// mesma palavra repetida domine o ranking.
const MAX_OCCURRENCES_PER_FIELD = 5

export type ScoreFields = {
  title?: string
  summary?: string
  body?: string
  categories?: string[]
}

/**
 * Pontua um item contra os tokens da query. Casamento **AND**: todos os tokens
 * precisam aparecer em algum campo; senão retorna 0 (item descartado). O score é
 * a soma das ocorrências ponderadas por campo. Query vazia → 0.
 */
export function scoreFields(queryTokens: string[], fields: ScoreFields): number {
  if (queryTokens.length === 0) return 0
  const title = normalizeText(fields.title ?? '')
  const summary = normalizeText(fields.summary ?? '')
  const body = normalizeText(fields.body ?? '')
  const categories = normalizeText((fields.categories ?? []).join(' '))
  const combined = `${title} ${summary} ${body} ${categories}`

  let score = 0
  for (const token of queryTokens) {
    if (!combined.includes(token)) return 0
    score += countOccurrences(title, token) * FIELD_WEIGHTS.title
    score += countOccurrences(categories, token) * FIELD_WEIGHTS.categories
    score += countOccurrences(summary, token) * FIELD_WEIGHTS.summary
    score += countOccurrences(body, token) * FIELD_WEIGHTS.body
  }
  return score
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0
  let count = 0
  let idx = haystack.indexOf(needle)
  while (idx !== -1) {
    count++
    // Para ao atingir o teto: num corpo grande com termo comum isso evita
    // varrer a string inteira (a contagem já está saturada no peso máximo).
    if (count >= MAX_OCCURRENCES_PER_FIELD) break
    idx = haystack.indexOf(needle, idx + needle.length)
  }
  return count
}

/** Monta a URL de `/search` preservando q + filtros de faceta ativos (`null` omite). */
export function buildSearchHref(params: {
  q: string
  kind?: string | null
  category?: string | null
}): string {
  const sp = new URLSearchParams()
  if (params.q) sp.set('q', params.q)
  if (params.kind) sp.set('kind', params.kind)
  if (params.category) sp.set('category', params.category)
  const qs = sp.toString()
  return qs ? `/search?${qs}` : '/search'
}
