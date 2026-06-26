import type { ContentStatus, ContentType } from './store'

// Rótulos pt-BR de tipo/estado de conteúdo. Módulo client-safe: só constantes +
// `import type` (não puxa o store server-only para bundles client). Compartilhado
// pela lista admin, ações e histórico de revisões.

export const CONTENT_STATUS_LABELS: Record<ContentStatus, string> = {
  draft: 'Rascunho',
  review: 'Em revisão',
  scheduled: 'Agendado',
  published: 'Publicado',
}

export const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  page: 'Página',
  post: 'Post',
  doc: 'Documentação',
  faq: 'FAQ',
}
