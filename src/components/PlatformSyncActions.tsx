'use client'

import { useState } from 'react'
import { postJson } from '@/lib/portalMutation'

// Ações do Platform Sync (client): rodar discovery em dry-run e reconciliar a
// auditoria. As rotas já existem; aqui é só o disparo + feedback. Discovery roda
// SEMPRE dry-run (apply é gated → 409 no backend). Recarrega a página no sucesso
// para refletir o novo estado.

type ActionState = { loading: boolean; message: string | null; error: boolean }

const IDLE: ActionState = { loading: false, message: null, error: false }

export function PlatformSyncActions({ onDone }: { onDone?: () => void } = {}) {
  const [discovery, setDiscovery] = useState<ActionState>(IDLE)
  const [reconcile, setReconcile] = useState<ActionState>(IDLE)

  async function run(
    path: string,
    body: unknown,
    okMessage: string,
    set: (s: ActionState) => void,
  ): Promise<void> {
    set({ loading: true, message: null, error: false })
    try {
      const { ok, data } = await postJson<{ message?: string }>(path, body)
      if (!ok) {
        set({ loading: false, message: data?.message ?? 'Ação falhou.', error: true })
        return
      }
      set({ loading: false, message: okMessage, error: false })
      onDone?.()
    } catch {
      set({ loading: false, message: 'Erro de rede.', error: true })
    }
  }

  return (
    <article className="status-panel" role="group" aria-label="Ações do Platform Sync">
      <strong>Ações</strong>
      <div className="button-row">
        <button
          className="button primary"
          type="button"
          disabled={discovery.loading}
          onClick={() =>
            run('/api/portal/admin/platform-sync/discovery', { dryRun: true }, 'Discovery (dry-run) concluído.', setDiscovery)
          }
        >
          {discovery.loading ? 'Rodando discovery…' : 'Rodar discovery (dry-run)'}
        </button>
        <button
          className="button ghost"
          type="button"
          disabled={reconcile.loading}
          onClick={() =>
            run('/api/portal/admin/platform-sync/audit/reconcile', {}, 'Reconciliação concluída.', setReconcile)
          }
        >
          {reconcile.loading ? 'Reconciliando…' : 'Reconciliar auditoria'}
        </button>
      </div>
      {discovery.message ? (
        <p className={discovery.error ? 'form-error' : 'form-hint'} role="status">
          {discovery.message}
        </p>
      ) : null}
      {reconcile.message ? (
        <p className={reconcile.error ? 'form-error' : 'form-hint'} role="status">
          {reconcile.message}
        </p>
      ) : null}
    </article>
  )
}
