import { notFound } from 'next/navigation'
import { bffJson, BffApiError } from '@/lib/bffClient'
import type { ContentItem, ContentRevisionSummary } from '@/lib/content/store'
import { RequireAccess } from '@/components/RequireAccess'
import { ContentEditor } from '@/components/ContentEditor'
import { RevisionHistory } from '@/components/RevisionHistory'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Editar conteúdo' }

// Editor admin — editar conteúdo (/admin/content/[id]/edit). Carrega o item pelo
// endpoint admin (inclui rascunho) e prefilla o ContentEditor em modo update.
// PUTa em /admin/content/[id]. 404 → notFound; demais erros → painel. Também
// carrega o histórico de revisões (Bloco 1) com reverter — fail-soft → [].

export const dynamic = 'force-dynamic'

export async function EditContentContent({ id }: { id: string }) {
  let item: ContentItem
  try {
    item = await bffJson<ContentItem>(`/api/portal/admin/content/${encodeURIComponent(id)}`)
  } catch (err) {
    if (err instanceof BffApiError && err.status === 404) notFound()
    return (
      <section className="page-stack">
        <div className="status-panel danger" role="status">
          <strong>Conteúdo indisponível</strong>
          <p>Não foi possível carregar o conteúdo para edição. Tente novamente.</p>
        </div>
      </section>
    )
  }

  let revisions: ContentRevisionSummary[] = []
  try {
    const data = await bffJson<{ revisions: ContentRevisionSummary[] }>(
      `/api/portal/admin/content/${encodeURIComponent(id)}/revisions`,
    )
    revisions = Array.isArray(data?.revisions) ? data.revisions : []
  } catch {
    // Histórico é complementar — falha não impede a edição.
    revisions = []
  }

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Administração · Conteúdo</span>
        <h1>Editar: {item.title}</h1>
        <p>O conteúdo é escrito em Markdown. A pré-visualização atualiza ao digitar.</p>
      </div>
      <ContentEditor
        mode="update"
        targetId={id}
        initial={{
          type: item.type,
          title: item.title,
          slug: item.slug,
          summary: item.summary,
          bodyMarkdown: item.bodyMarkdown,
          status: item.status,
          scheduledFor: item.scheduledFor,
        }}
      />
      <RevisionHistory contentId={id} revisions={revisions} />
    </section>
  )
}

export default async function EditContentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <RequireAccess adminOnly>
      <EditContentContent id={id} />
    </RequireAccess>
  )
}
