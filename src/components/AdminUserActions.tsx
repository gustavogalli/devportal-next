'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { postJson } from '@/lib/portalMutation'

// Ação de moderação de um usuário na tela /admin/users (client). Mostra o botão
// certo por status: pending→Aprovar, active→Bloquear, blocked→Desbloquear. Posta
// na rota correspondente (same-origin + cookie XSRF via postJson) e recarrega a
// página no sucesso. Erro do backend é exibido inline.

type UserStatus = 'pending' | 'active' | 'blocked'

// Por status: o rótulo do botão, o sufixo da rota e a classe visual.
const ACTION: Record<
  UserStatus,
  { label: string; pendingLabel: string; segment: string; variant: string } | null
> = {
  pending: { label: 'Aprovar', pendingLabel: 'Aprovando…', segment: 'approve', variant: 'primary' },
  active: { label: 'Bloquear', pendingLabel: 'Bloqueando…', segment: 'block', variant: 'ghost' },
  blocked: { label: 'Desbloquear', pendingLabel: 'Desbloqueando…', segment: 'unblock', variant: 'primary' },
}

export function AdminUserActions({
  userId,
  status,
}: {
  userId: string
  status: UserStatus
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const action = ACTION[status]
  if (!action) return null

  async function run(): Promise<void> {
    if (!action) return
    setLoading(true)
    setError(null)
    try {
      const { ok, data } = await postJson<{ message?: string }>(
        `/api/portal/admin/users/${encodeURIComponent(userId)}/${action.segment}`,
      )
      setLoading(false)
      if (!ok) {
        setError(data?.message ?? 'Não foi possível concluir a ação.')
        return
      }
      router.refresh()
    } catch {
      setLoading(false)
      setError('Erro de rede.')
    }
  }

  return (
    <div className="admin-user-actions">
      <button
        className={`button ${action.variant}`}
        type="button"
        disabled={loading}
        onClick={run}
      >
        {loading ? action.pendingLabel : action.label}
      </button>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
