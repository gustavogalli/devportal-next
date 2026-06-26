'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { postJson } from '@/lib/portalMutation'
import type { PartnerAccessConfig } from '@/lib/partnerAccess'

// Editor da matriz domínio/grupo de partner-access (client) → POST
// /api/portal/admin/partner-access. A config é um objeto aninhado (access/
// approval/domains/roles); o editor envia o JSON inteiro e a validação canônica
// (Zod) + persistência durável (Cloud SQL) rodam no backend, que devolve 422
// com erros de campo quando inválido.

export function PartnerAccessEditor({ initialConfig }: { initialConfig: PartnerAccessConfig }) {
  const router = useRouter()
  const [text, setText] = useState(() => JSON.stringify(initialConfig, null, 2))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setError(null)
    setSavedMessage(null)

    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      setError('JSON inválido. Revise a sintaxe antes de salvar.')
      return
    }

    setLoading(true)
    try {
      const { ok, data } = await postJson<{ message?: string }>(
        '/api/portal/admin/partner-access',
        { config: parsed },
      )
      setLoading(false)
      if (!ok) {
        setError(data?.message ?? 'Não foi possível salvar a matriz de parceiros.')
        return
      }
      setSavedMessage(data?.message ?? 'Matriz salva.')
      router.refresh()
    } catch {
      setLoading(false)
      setError('Erro de rede.')
    }
  }

  return (
    <form className="form-stack" onSubmit={submit} noValidate aria-label="Editar matriz de parceiros">
      <label className="field">
        <span>Configuração (JSON)</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={16}
          spellCheck={false}
          aria-label="Configuração de partner-access em JSON"
        />
      </label>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {savedMessage ? (
        <p className="form-success" role="status">
          {savedMessage}
        </p>
      ) : null}

      <div className="button-row">
        <button className="button primary" type="submit" disabled={loading}>
          {loading ? 'Salvando…' : 'Salvar matriz'}
        </button>
      </div>
    </form>
  )
}
