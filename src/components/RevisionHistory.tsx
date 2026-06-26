'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { postJson } from '@/lib/portalMutation'
import type { ContentRevisionSummary } from '@/lib/content/store'
import { CONTENT_STATUS_LABELS } from '@/lib/content/labels'

// Bloco 1 (workflow/moderação) — histórico de revisões na tela de edição. Lista
// as revisões (mais nova primeiro) e permite reverter para uma anterior. Reverter
// restaura o texto/slug como RASCUNHO (não republica) e grava nova revisão.

function formatDateTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR')
}

export function RevisionHistory({
  contentId,
  revisions,
}: {
  contentId: string
  revisions: ContentRevisionSummary[]
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function revert(revisionId: string): Promise<void> {
    if (
      !window.confirm(
        'Reverter para esta revisão? O conteúdo atual passa a rascunho com o texto desta revisão.',
      )
    ) {
      return
    }
    setBusy(true)
    try {
      const { ok } = await postJson(
        `/api/portal/admin/content/${encodeURIComponent(contentId)}/revert`,
        { revisionId },
      )
      if (ok) router.refresh()
    } finally {
      setBusy(false)
    }
  }

  if (revisions.length === 0) {
    return (
      <section className="revision-history" aria-label="Histórico de revisões">
        <h2>Histórico de revisões</h2>
        <p className="muted">Nenhuma revisão registrada ainda.</p>
      </section>
    )
  }

  return (
    <section className="revision-history" aria-label="Histórico de revisões">
      <h2>Histórico de revisões</h2>
      <table className="data-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Quando</th>
            <th>Editor</th>
            <th>Estado</th>
            <th>Nota</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          {revisions.map((r, i) => (
            <tr key={r.id}>
              <td>{r.revision}</td>
              <td>{formatDateTime(r.createdAt)}</td>
              <td>{r.editorId}</td>
              <td>
                <span className="tag">{CONTENT_STATUS_LABELS[r.status] ?? r.status}</span>
              </td>
              <td>{r.note}</td>
              <td>
                {i === 0 ? (
                  <span className="muted">atual</span>
                ) : (
                  <button
                    type="button"
                    className="button ghost"
                    disabled={busy}
                    onClick={() => revert(r.id)}
                  >
                    Reverter
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
