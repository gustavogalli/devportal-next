import { RequireAccess } from '@/components/RequireAccess'
import { CatalogEditor } from '@/components/CatalogEditor'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Novo item do catálogo' }

// Editor admin — criar API Doc (/admin/catalog/new). POSTa em /admin/catalog;
// publicar passa pelo quality gate bloqueante no backend.

export const dynamic = 'force-dynamic'

export function NewCatalogContent() {
  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Administração · Catálogo</span>
        <h1>Novo API Doc</h1>
        <p>Crie um novo API Doc. Para publicar, a spec precisa passar pelo quality gate.</p>
      </div>
      <CatalogEditor mode="create" />
    </section>
  )
}

export default function NewCatalogPage() {
  return (
    <RequireAccess adminOnly>
      <NewCatalogContent />
    </RequireAccess>
  )
}
