'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { deleteJson, postJson } from '@/lib/portalMutation'

// Mutações da aplicação (client): gerar nova credencial e excluir o app. As
// rotas já existem (POST .../credentials, DELETE .../apps/[app]); aqui é o
// disparo + feedback. Credencial herda os produtos da preferida (sem body).

function credentialsPath(appPath: string): string {
  return `/api/portal/apps/${encodeURIComponent(appPath)}/credentials`
}
function appPathUrl(appPath: string): string {
  return `/api/portal/apps/${encodeURIComponent(appPath)}`
}

export function CredentialCreateButton({ appPath }: { appPath: string }) {
  const router = useRouter()
  const [state, setState] = useState<{ loading: boolean; message: string | null; error: boolean }>({
    loading: false,
    message: null,
    error: false,
  })

  async function create(): Promise<void> {
    setState({ loading: true, message: null, error: false })
    try {
      const { ok, data } = await postJson<{ message?: string }>(credentialsPath(appPath))
      if (!ok) {
        setState({ loading: false, message: data?.message ?? 'Não foi possível gerar a credencial.', error: true })
        return
      }
      setState({ loading: false, message: 'Credencial gerada.', error: false })
      router.refresh()
    } catch {
      setState({ loading: false, message: 'Erro de rede.', error: true })
    }
  }

  return (
    <div className="action-block">
      <button className="button primary" type="button" disabled={state.loading} onClick={create}>
        {state.loading ? 'Gerando…' : 'Gerar nova credencial'}
      </button>
      {state.message ? (
        <p className={state.error ? 'form-error' : 'form-hint'} role="status">
          {state.message}
        </p>
      ) : null}
    </div>
  )
}

export function AppDeleteButton({ appPath }: { appPath: string }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove(): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      const { ok, data } = await deleteJson<{ message?: string }>(appPathUrl(appPath))
      if (!ok) {
        setLoading(false)
        setError(data?.message ?? 'Não foi possível excluir a aplicação.')
        return
      }
      router.push('/apps')
    } catch {
      setLoading(false)
      setError('Erro de rede.')
    }
  }

  if (!confirming) {
    return (
      <button className="button ghost" type="button" onClick={() => setConfirming(true)}>
        Excluir
      </button>
    )
  }

  return (
    <span className="confirm-inline">
      <span>Confirmar exclusão?</span>
      <button className="button danger" type="button" disabled={loading} onClick={remove}>
        {loading ? 'Excluindo…' : 'Confirmar'}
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
