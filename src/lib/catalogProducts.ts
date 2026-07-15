// Catálogo de Produtos (/catalog) — conteúdo semente do design (Figma).
//
// ⚠️ Dados representativos do handoff, ainda NÃO ligados ao BFF. O shape abaixo
// foi desenhado para ser trocado por uma fonte real (ex.: /api/portal/products
// enriquecido com estado contratado/tags/nº de APIs) sem mexer na página. Ao
// migrar, manter os campos e apenas substituir a origem de `catalogProducts`.

export type CatalogProductStatus = 'active' | 'not-contracted'
export type CatalogProductIcon = 'calendar' | 'results'

export type CatalogProduct = {
  id: string
  slug: string
  name: string
  description: string
  status: CatalogProductStatus
  tags: string[]
  apisIncluded: number
  icon: CatalogProductIcon
}

export const catalogProducts: CatalogProduct[] = [
  {
    id: 'agendamento-de-exames',
    slug: 'agendamento-de-exames',
    name: 'Agendamento de Exames',
    description:
      'Agende consultas e exames, gerencie disponibilidade e envie confirmações em tempo real.',
    status: 'active',
    tags: ['agendamento', 'consulta', 'disponibilidade'],
    apisIncluded: 4,
    icon: 'calendar',
  },
  {
    id: 'resultado-de-exames',
    slug: 'resultado-de-exames',
    name: 'Resultado de Exames',
    description:
      'Resultados laboratoriais, laudos assinados digitalmente e histórico clínico completo com suporte a FHIR R4 e JSON.',
    status: 'not-contracted',
    tags: ['resultados', 'laudos', 'imagens'],
    apisIncluded: 4,
    icon: 'results',
  },
]
