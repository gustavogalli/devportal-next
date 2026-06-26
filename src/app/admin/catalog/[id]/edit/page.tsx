import { notFound } from 'next/navigation'
import { bffJson, BffApiError } from '@/lib/bffClient'
import type { AdminCatalogItem } from '@/lib/adminService'
import { isValidNid } from '@/lib/validators'
import { RequireAccess } from '@/components/RequireAccess'
import { CatalogEditor } from '@/components/CatalogEditor'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Editar item do catálogo' }

// Editor admin — atualizar API Doc (/admin/catalog/[id]/edit). Carrega o item
// pelo endpoint individual (GET /admin/catalog/[id]) para pré-preencher os
// metadados — evita transferir o catálogo inteiro só para achar um registro. A
// spec/descrição só são reenviadas se preenchidas (update é patch parcial).

export const dynamic = 'force-dynamic'

export async function EditCatalogContent({ id }: { id: string }) {
  // id malformado → 404 (mesma UX de antes; e evita um round-trip ao BFF, que
  // de toda forma rejeitaria com 400). A rota individual valida o NID também.
  if (!isValidNid(id)) notFound()

  let item: AdminCatalogItem
  try {
    item = await bffJson<AdminCatalogItem>(`/api/portal/admin/catalog/${encodeURIComponent(id)}`)
  } catch (err) {
    if (err instanceof BffApiError && err.status === 404) notFound()
    return (
      <section className="page-stack">
        <div className="status-panel danger" role="status">
          <strong>Catálogo indisponível</strong>
          <p>Não foi possível carregar o API Doc para edição. Tente novamente.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Administração · Catálogo</span>
        <h1>Editar: {item.title}</h1>
        <p>Deixe a spec/descrição em branco para manter o conteúdo atual.</p>
      </div>
      <CatalogEditor
        mode="update"
        targetId={id}
        initial={{
          title: item.title,
          slug: item.slug,
          summary: item.summary,
          apiProducts: item.apiProducts,
          isPublished: item.isPublished ?? false,
        }}
      />
    </section>
  )
}

export default async function EditCatalogPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <RequireAccess adminOnly>
      <EditCatalogContent id={id} />
    </RequireAccess>
  )
}
