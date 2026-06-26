import Link from 'next/link'
import { bffJson } from '@/lib/bffClient'
import type { AdminContentListItem } from '@/lib/content/store'
import { CONTENT_STATUS_LABELS, CONTENT_TYPE_LABELS } from '@/lib/content/labels'
import { RequireAccess } from '@/components/RequireAccess'
import { ContentActions } from '@/components/ContentActions'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Conteúdo' }

// CMS Increment 2 + Bloco 1 — Admin Conteúdo (/admin/content). Lista TODOS os
// itens editoriais (rascunho/revisão/agendado/publicado), com transições de
// moderação/excluir/editar por linha. default = <RequireAccess adminOnly>;
// AdminContentContent (named) é testado direto. Reusa o store Node-owned.

export const dynamic = 'force-dynamic'

const TYPE_LABELS = CONTENT_TYPE_LABELS

function ContentHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Conteúdo</h1>
      <p>Páginas, posts, documentação e FAQ gerenciados pelo portal (Markdown).</p>
      <Link className="button primary" href="/admin/content/new">
        Novo conteúdo
      </Link>
    </div>
  )
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR')
}

export async function AdminContentContent() {
  let items: AdminContentListItem[]
  try {
    const data = await bffJson<{ items: AdminContentListItem[] }>('/api/portal/admin/content')
    items = data.items
  } catch {
    return (
      <section className="page-stack">
        <ContentHeading />
        <div className="status-panel danger" role="status">
          <strong>Conteúdo indisponível</strong>
          <p>Não foi possível carregar o conteúdo agora. Tente novamente.</p>
        </div>
      </section>
    )
  }

  if (items.length === 0) {
    return (
      <section className="page-stack">
        <ContentHeading />
        <div className="status-panel" role="status">
          <strong>Nenhum conteúdo ainda</strong>
          <p>Crie a primeira página, post, documentação ou FAQ.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <ContentHeading />

      <table className="data-table">
        <thead>
          <tr>
            <th>Título</th>
            <th>Tipo</th>
            <th>Status</th>
            <th>Slug</th>
            <th>Atualizado</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id}>
              <td>{it.title}</td>
              <td>{TYPE_LABELS[it.type] ?? it.type}</td>
              <td>
                <span className="tag">{CONTENT_STATUS_LABELS[it.status] ?? it.status}</span>
                {it.status === 'scheduled' && it.scheduledFor ? (
                  <span className="muted"> · {formatDate(it.scheduledFor)}</span>
                ) : null}
              </td>
              <td>{it.slug}</td>
              <td>{formatDate(it.updatedAt)}</td>
              <td>
                <div className="button-row">
                  <Link
                    className="button ghost"
                    href={`/admin/content/${encodeURIComponent(it.id)}/edit`}
                  >
                    Editar
                  </Link>
                  <ContentActions id={it.id} status={it.status} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export default function AdminContentPage() {
  return (
    <RequireAccess adminOnly>
      <AdminContentContent />
    </RequireAccess>
  )
}
