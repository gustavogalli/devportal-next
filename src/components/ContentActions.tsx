'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { putJson, deleteJson } from '@/lib/portalMutation'
import type { ContentStatus } from '@/lib/content/store'

// Ações por linha na lista de conteúdo (client) — transições do fluxo de
// moderação Rascunho→Revisão→Publicado (+ Agendado) via PUT {status} e excluir
// via DELETE. Same-origin + cookie XSRF (portalMutation); recarrega no sucesso.

export function ContentActions({ id, status }: { id: string; status: ContentStatus }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const path = `/api/portal/admin/content/${encodeURIComponent(id)}`

  async function setStatus(next: ContentStatus): Promise<void> {
    setBusy(true)
    try {
      const { ok } = await putJson(path, { status: next })
      if (ok) router.refresh()
    } finally {
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    if (!window.confirm('Excluir este conteúdo? Esta ação não pode ser desfeita.')) return
    setBusy(true)
    try {
      const { ok } = await deleteJson(path)
      if (ok) router.refresh()
    } finally {
      setBusy(false)
    }
  }

  // Botões de transição contextual por estado atual.
  const transitions: { label: string; next: ContentStatus; variant: string }[] =
    status === 'draft'
      ? [
          { label: 'Enviar para revisão', next: 'review', variant: 'ghost' },
          { label: 'Publicar', next: 'published', variant: 'ghost' },
        ]
      : status === 'review'
        ? [
            { label: 'Publicar', next: 'published', variant: 'ghost' },
            { label: 'Voltar a rascunho', next: 'draft', variant: 'ghost' },
          ]
        : status === 'scheduled'
          ? [
              { label: 'Publicar agora', next: 'published', variant: 'ghost' },
              { label: 'Cancelar agendamento', next: 'draft', variant: 'ghost' },
            ]
          : [{ label: 'Despublicar', next: 'draft', variant: 'ghost' }]

  return (
    <div className="button-row">
      {transitions.map((t) => (
        <button
          key={t.next + t.label}
          type="button"
          className={`button ${t.variant}`}
          disabled={busy}
          onClick={() => setStatus(t.next)}
        >
          {t.label}
        </button>
      ))}
      <button type="button" className="button danger" disabled={busy} onClick={remove}>
        Excluir
      </button>
    </div>
  )
}
