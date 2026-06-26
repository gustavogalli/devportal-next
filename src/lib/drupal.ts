// Tipos legados JSON:API preservados apenas para mapeadores/testes de paridade
// durante a migração. O runtime Drupal JSON:API foi retirado do Node BFF HML.

export type JsonApiResource<TAttrs = Record<string, unknown>> = {
  id: string
  type: string
  attributes: TAttrs
  relationships?: Record<
    string,
    { data?: { id: string; type: string } | { id: string; type: string }[] }
  >
}

export type JsonApiCollection<TAttrs = Record<string, unknown>> = {
  data?: JsonApiResource<TAttrs>[]
  links?: { self?: { href: string }; next?: { href: string } }
  included?: JsonApiResource[]
}

export type DrupalGetOptions = {
  signal?: AbortSignal
  timeoutMs?: number
  retries?: number
  cache?: boolean
  cacheTtlMs?: number
}

export function __clearDrupalCacheForTests(): void {
  // No-op: cache Drupal JSON:API não existe mais no runtime Node HML.
}

export async function drupalJsonApiGet(): Promise<never> {
  throw new Error(
    'Drupal JSON:API runtime foi removido do Node BFF HML; use os servicos Node locais.',
  )
}
