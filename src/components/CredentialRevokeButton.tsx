'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { postJson } from '@/lib/portalMutation'

// Mutação client: revogar uma credencial de um app. A rota já existe
// (POST .../credentials/[key]/revoke); aqui é o disparo + confirmação +
// feedback. Sem body (a ação vem do segmento de path "revoke"). App e key
// são codificados para a URL.

function revokePath(appPath: string, consumerKey: string): string {
  return `/api/portal/apps/${encodeURIComponent(appPath)}/credentials/${encodeURIComponent(consumerKey)}/revoke`
}

export function CredentialRevokeButton({
  app,
  consumerKey,
}: {
  app: string
  consumerKey: string
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function revoke(): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      const { ok, data } = await postJson<{ message?: string }>(revokePath(app, consumerKey))
      if (!ok) {
        setLoading(false)
        setError(data?.message ?? 'Não foi possível revogar a credencial.')
        return
      }
      router.refresh()
    } catch {
      setLoading(false)
      setError('Erro de rede.')
    }
  }

  if (!confirming) {
    return (
      <button className="button ghost" type="button" onClick={() => setConfirming(true)}>
        Revogar
      </button>
    )
  }

  return (
    <span className="confirm-inline">
      <span>Confirmar revogação?</span>
      <button className="button danger" type="button" disabled={loading} onClick={revoke}>
        {loading ? 'Revogando…' : 'Confirmar'}
      </button>
      <button className="button ghost" type="button" disabled={loading} onClick={() => setConfirming(false)}>
        Cancelar
      </button>
      {error ? (
        <p className="form-error" role="status">
          {error}
        </p>
      ) : null}
    </span>
  )
}
