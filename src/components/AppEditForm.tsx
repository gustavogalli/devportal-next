'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { putJson } from '@/lib/portalMutation'

// Edição de app (name/callback). A rota PUT já existe (PUT .../apps/[app]);
// aqui é o form inline + feedback. Editar o "nome" altera o rótulo de exibição
// (atributo DisplayName no Apigee), não a identidade do app — ver
// updateAppForUser. O backend revalida callbackUrl (DRR-012, HTTPS-only).

function appPathUrl(appPath: string): string {
  return `/api/portal/apps/${encodeURIComponent(appPath)}`
}

export function AppEditForm({
  appPath,
  name,
  callbackUrl,
}: {
  appPath: string
  name: string
  callbackUrl: string
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [nameValue, setNameValue] = useState(name)
  const [callbackValue, setCallbackValue] = useState(callbackUrl)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState(false)

  function open(): void {
    // Recarrega os campos do estado atual ao reabrir (descarta edições não salvas).
    setNameValue(name)
    setCallbackValue(callbackUrl)
    setMessage(null)
    setError(false)
    setEditing(true)
  }

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setLoading(true)
    setMessage(null)
    setError(false)
    try {
      const { ok, data } = await putJson<{ message?: string }>(appPathUrl(appPath), {
        name: nameValue,
        callbackUrl: callbackValue,
      })
      setLoading(false)
      if (!ok) {
        setError(true)
        setMessage(data?.message ?? 'Não foi possível atualizar a aplicação.')
        return
      }
      setMessage('App atualizado.')
      setEditing(false)
      router.refresh()
    } catch {
      setLoading(false)
      setError(true)
      setMessage('Erro de rede.')
    }
  }

  if (!editing) {
    return (
      <div className="action-block">
        <button className="button ghost" type="button" onClick={open}>
          Editar
        </button>
        {message && !error ? (
          <p className="form-hint" role="status">
            {message}
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <form className="action-block edit-form" onSubmit={save} noValidate>
      <div className="field">
        <label htmlFor="app-edit-name">Nome de exibição</label>
        <input
          id="app-edit-name"
          type="text"
          value={nameValue}
          onChange={(e) => setNameValue(e.target.value)}
          disabled={loading}
        />
      </div>
      <div className="field">
        <label htmlFor="app-edit-callback">Callback URL</label>
        <input
          id="app-edit-callback"
          type="url"
          value={callbackValue}
          onChange={(e) => setCallbackValue(e.target.value)}
          disabled={loading}
        />
      </div>
      <div className="button-row">
        <button className="button primary" type="submit" disabled={loading}>
          {loading ? 'Salvando…' : 'Salvar'}
        </button>
        <button
          className="button ghost"
          type="button"
          disabled={loading}
          onClick={() => setEditing(false)}
        >
          Cancelar
        </button>
      </div>
      {message ? (
        <p className={error ? 'form-error' : 'form-hint'} role="status">
          {message}
        </p>
      ) : null}
    </form>
  )
}
