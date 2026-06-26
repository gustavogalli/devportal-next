import type { Metadata } from 'next'
import Link from 'next/link'
import { listTaxonomyVocabularies, listTaxonomyTerms } from '@/lib/taxonomy/store'
import { buildTermTree, type TermNode } from '@/lib/taxonomy/tree'

// Bloco 2 (taxonomia) — índice público de categorias. Server Component que lê a
// taxonomia Node-owned direto do store (como /blog lê o content store). Cada
// termo linka para a sua página /categories/[slug].

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Categorias',
  description: 'Navegue pelas categorias de APIs e conteúdo do Portal do Desenvolvedor DASA.',
}

function TermLinks({ nodes }: { nodes: TermNode[] }) {
  return (
    <ul className="taxonomy-tree">
      {nodes.map((node) => (
        <li key={node.id} className="taxonomy-term">
          <Link href={`/categories/${encodeURIComponent(node.slug)}`}>{node.name}</Link>
          {node.children.length > 0 ? <TermLinks nodes={node.children} /> : null}
        </li>
      ))}
    </ul>
  )
}

export default async function CategoriesPage() {
  const [vocabularies, terms] = await Promise.all([
    listTaxonomyVocabularies(),
    listTaxonomyTerms(),
  ])

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Categorias</span>
        <h1>Categorias</h1>
        <p>Áreas e vocabulários que organizam as APIs e o conteúdo do portal.</p>
      </div>

      {vocabularies.length === 0 ? (
        <div className="status-panel" role="status">
          <strong>Nenhuma categoria ainda</strong>
          <p>As categorias aparecem aqui quando o time as cadastra na administração.</p>
        </div>
      ) : (
        vocabularies.map((vocab) => {
          const tree = buildTermTree(terms.filter((t) => t.vocabularyId === vocab.id))
          return (
            <article key={vocab.id} className="api-card">
              <h2>{vocab.label}</h2>
              {vocab.description ? <p>{vocab.description}</p> : null}
              {tree.length === 0 ? (
                <p className="muted">Sem termos cadastrados.</p>
              ) : (
                <TermLinks nodes={tree} />
              )}
            </article>
          )
        })
      )}
    </section>
  )
}
