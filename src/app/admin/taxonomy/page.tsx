import type { Metadata } from 'next'
import { bffJson } from '@/lib/bffClient'
import type { Term, Vocabulary } from '@/lib/taxonomy/store'
import { RequireAccess } from '@/components/RequireAccess'
import { TaxonomyManager } from '@/components/TaxonomyManager'

export const metadata: Metadata = { title: 'Taxonomia' }

// Bloco 2 (taxonomia) — Admin Taxonomia (/admin/taxonomy). Carrega vocabulários +
// termos via o BFF admin e entrega ao TaxonomyManager (client). default =
// <RequireAccess adminOnly>; AdminTaxonomyContent (named) é testado direto.

export const dynamic = 'force-dynamic'

function TaxonomyHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Taxonomia</h1>
      <p>
        Vocabulários e termos hierárquicos que organizam o catálogo e o conteúdo. Cada
        termo tem uma página pública em <code>/categories/&lt;slug&gt;</code>.
      </p>
    </div>
  )
}

export async function AdminTaxonomyContent() {
  let vocabularies: Vocabulary[]
  let terms: Term[]
  try {
    const [vocabRes, termRes] = await Promise.all([
      bffJson<{ vocabularies: Vocabulary[] }>('/api/portal/admin/taxonomy/vocabularies'),
      bffJson<{ terms: Term[] }>('/api/portal/admin/taxonomy/terms'),
    ])
    vocabularies = vocabRes.vocabularies
    terms = termRes.terms
  } catch {
    return (
      <section className="page-stack">
        <TaxonomyHeading />
        <div className="status-panel danger" role="status">
          <strong>Taxonomia indisponível</strong>
          <p>Não foi possível carregar a taxonomia agora. Tente novamente.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <TaxonomyHeading />
      <TaxonomyManager vocabularies={vocabularies} terms={terms} />
    </section>
  )
}

export default function AdminTaxonomyPage() {
  return (
    <RequireAccess adminOnly>
      <AdminTaxonomyContent />
    </RequireAccess>
  )
}
