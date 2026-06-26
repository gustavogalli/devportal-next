'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { postJson } from '@/lib/portalMutation'

// Editor de API Doc do catálogo (client) — criar (POST /admin/catalog) ou
// atualizar (POST /admin/catalog/[id]). O quality gate bloqueante roda no
// backend: publicar uma spec incompleta volta 422 e a mensagem é exibida aqui.

export type CatalogEditorInitial = {
  title?: string
  slug?: string
  summary?: string
  body?: string
  apiProducts?: string[]
  openapiSpec?: string | null
  isPublished?: boolean
}

type Props =
  | { mode: 'create'; targetId?: undefined; initial?: CatalogEditorInitial }
  | { mode: 'update'; targetId: string; initial?: CatalogEditorInitial }

export function CatalogEditor({ mode, targetId, initial }: Props) {
  const router = useRouter()
  const [title, setTitle] = useState(initial?.title ?? '')
  const [slug, setSlug] = useState(initial?.slug ?? '')
  const [summary, setSummary] = useState(initial?.summary ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [apiProducts, setApiProducts] = useState((initial?.apiProducts ?? []).join(', '))
  const [openapiSpec, setOpenapiSpec] = useState(initial?.openapiSpec ?? '')
  const [isPublished, setIsPublished] = useState(initial?.isPublished ?? false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setLoading(true)
    setError(null)
    const payload: Record<string, unknown> = {
      title: title.trim(),
      slug: slug.trim(),
      summary: summary.trim(),
      apiProducts: apiProducts.split(',').map((p) => p.trim()).filter(Boolean),
      categories: [] as string[],
      imageUrl: null,
      isPublished,
    }
    if (mode === 'create') {
      // Create envia tudo (vazio → null para a spec).
      payload.body = body
      payload.openapiSpec = openapiSpec.trim() === '' ? null : openapiSpec
    } else {
      // Update é patch parcial: só inclui body/spec se preenchidos, para não
      // apagar o conteúdo existente ao editar apenas metadados.
      if (body.trim() !== '') payload.body = body
      if (openapiSpec.trim() !== '') payload.openapiSpec = openapiSpec
    }
    const path = mode === 'create' ? '/api/portal/admin/catalog' : `/api/portal/admin/catalog/${encodeURIComponent(targetId)}`
    try {
      const { ok, data } = await postJson<{ message?: string }>(path, payload)
      if (!ok) {
        setLoading(false)
        setError(data?.message ?? 'Não foi possível salvar o API Doc.')
        return
      }
      router.push('/admin/catalog')
    } catch {
      setLoading(false)
      setError('Erro de rede.')
    }
  }

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <label className="field">
        <span>Título</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} required />
      </label>
      <label className="field">
        <span>Slug</span>
        <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="ex.: vinc-fhir-delivery" />
      </label>
      <label className="field">
        <span>Resumo</span>
        <input value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      <label className="field">
        <span>Descrição (HTML)</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
      </label>
      <label className="field">
        <span>API Products (separados por vírgula)</span>
        <input value={apiProducts} onChange={(e) => setApiProducts(e.target.value)} />
      </label>
      <label className="field">
        <span>Spec OpenAPI/Swagger (texto)</span>
        <textarea value={openapiSpec} onChange={(e) => setOpenapiSpec(e.target.value)} rows={8} />
      </label>
      <label className="field-inline">
        <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
        <span>Publicar (passa pelo quality gate)</span>
      </label>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="button-row">
        <button className="button primary" type="submit" disabled={loading || title.trim() === ''}>
          {loading ? 'Salvando…' : mode === 'create' ? 'Criar API Doc' : 'Salvar alterações'}
        </button>
      </div>
    </form>
  )
}
