import { RequireAccess } from '@/components/RequireAccess'
import { ContentEditor } from '@/components/ContentEditor'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Novo conteúdo' }

// Editor admin — criar conteúdo (/admin/content/new). POSTa em /admin/content.

export const dynamic = 'force-dynamic'

export function NewContentContent() {
  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Administração · Conteúdo</span>
        <h1>Novo conteúdo</h1>
        <p>Crie uma página, post, documentação ou FAQ. O conteúdo é escrito em Markdown.</p>
      </div>
      <ContentEditor mode="create" />
    </section>
  )
}

export default function NewContentPage() {
  return (
    <RequireAccess adminOnly>
      <NewContentContent />
    </RequireAccess>
  )
}
