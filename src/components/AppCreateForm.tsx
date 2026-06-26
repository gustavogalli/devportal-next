'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { postJson } from '@/lib/portalMutation'

// Formulário de criação de app (POST /api/portal/apps).
// Props: lista de produtos disponíveis para seleção.
// Validação client básica (nome obrigatório + ≥1 produto); o backend revalida
// com createAppBodySchema (DRR-012 callbackUrl HTTPS-only, apiProducts mínimo 1).

export function AppCreateForm({
  availableProducts,
}: {
  availableProducts: { id: string; label: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [nameValue, setNameValue] = useState('')
  const [callbackValue, setCallbackValue] = useState('')
  const [selectedProducts, setSelectedProducts] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [isError, setIsError] = useState(false)

  const hasProducts = availableProducts.length > 0

  function openForm(): void {
    setNameValue('')
    setCallbackValue('')
    setSelectedProducts([])
    setMessage(null)
    setIsError(false)
    setOpen(true)
  }

  function toggleProduct(id: string): void {
    setSelectedProducts((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    )
  }

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setMessage(null)
    setIsError(false)

    if (!nameValue.trim()) {
      setIsError(true)
      setMessage('O nome da aplicação é obrigatório.')
      return
    }
    if (selectedProducts.length === 0) {
      setIsError(true)
      setMessage('Selecione ao menos um produto.')
      return
    }

    setLoading(true)
    try {
      const { ok, data } = await postJson<{ message?: string }>('/api/portal/apps', {
        name: nameValue,
        callbackUrl: callbackValue,
        apiProducts: selectedProducts,
      })
      setLoading(false)
      if (!ok) {
        setIsError(true)
        setMessage((data as { message?: string })?.message ?? 'Não foi possível criar a aplicação.')
        return
      }
      setIsError(false)
      setMessage('App criado com sucesso.')
      setOpen(false)
      router.refresh()
    } catch {
      setLoading(false)
      setIsError(true)
      setMessage('Erro de rede.')
    }
  }

  if (!open) {
    return (
      <div className="action-block">
        <div className="button-row">
          <button className="button primary" type="button" onClick={openForm}>
            Novo app
          </button>
        </div>
        {message && !isError ? (
          <p className="form-hint" role="status">
            {message}
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <form className="action-block edit-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="app-create-name">Nome da aplicação</label>
        <input
          id="app-create-name"
          type="text"
          value={nameValue}
          onChange={(e) => setNameValue(e.target.value)}
          disabled={loading}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="app-create-callback">Callback URL</label>
        <input
          id="app-create-callback"
          type="url"
          value={callbackValue}
          onChange={(e) => setCallbackValue(e.target.value)}
          disabled={loading}
          placeholder="https://…"
        />
      </div>

      {hasProducts ? (
        <fieldset className="product-checklist" disabled={loading}>
          <legend>Produtos</legend>
          {availableProducts.map((product) => (
            <label key={product.id} className="product-checklist-item">
              <input
                type="checkbox"
                value={product.id}
                checked={selectedProducts.includes(product.id)}
                onChange={() => toggleProduct(product.id)}
              />
              {product.label}
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="form-hint" role="status">
          Nenhum produto disponível para seleção no momento.
        </p>
      )}

      <div className="button-row">
        <button
          className="button primary"
          type="submit"
          disabled={loading || !hasProducts}
        >
          {loading ? 'Criando…' : 'Criar app'}
        </button>
        <button
          className="button ghost"
          type="button"
          disabled={loading}
          onClick={() => setOpen(false)}
        >
          Cancelar
        </button>
      </div>

      {message ? (
        <p className={isError ? 'form-error' : 'form-hint'} role="status">
          {message}
        </p>
      ) : null}
    </form>
  )
}
