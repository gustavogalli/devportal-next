'use client'

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { useRouter } from 'next/navigation'
import { postJson, putJson } from '@/lib/portalMutation'
import { renderMarkdown } from '@/lib/markdown/render'
import { applyMarkdownAction, type MarkdownAction } from '@/lib/markdown/editorActions'
import { MarkdownToolbar } from '@/components/MarkdownToolbar'
import type { ContentStatus, ContentType } from '@/lib/content/store'

// Editor de conteúdo editorial (client) — criar (POST /admin/content) ou
// atualizar (PUT /admin/content/[id]). O store valida (slug único, limites) no
// backend: reprovar volta 422 e a mensagem é exibida aqui. Pré-visualização do
// Markdown usa renderMarkdown (escape-first, seguro por construção).
//
// NÃO importa valores do store (puxaria mysql2/drizzle pro bundle client — só
// `import type`); as opções de tipo são uma lista local.

const TYPE_OPTIONS: { value: ContentType; label: string }[] = [
  { value: 'page', label: 'Página' },
  { value: 'post', label: 'Post (blog)' },
  { value: 'doc', label: 'Documentação' },
  { value: 'faq', label: 'FAQ' },
]

// Fluxo de moderação Rascunho→Revisão→Publicado (+ Agendado). Lista local — não
// importa valores do store (puxaria mysql2/drizzle pro bundle client).
const STATUS_OPTIONS: { value: ContentStatus; label: string }[] = [
  { value: 'draft', label: 'Rascunho' },
  { value: 'review', label: 'Em revisão' },
  { value: 'published', label: 'Publicado' },
  { value: 'scheduled', label: 'Agendado' },
]

/** ISO → valor de <input type="datetime-local"> (YYYY-MM-DDTHH:mm, horário local). */
function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export type ContentEditorInitial = {
  type?: ContentType
  title?: string
  slug?: string
  summary?: string
  bodyMarkdown?: string
  status?: ContentStatus
  scheduledFor?: string | null
}

type Props =
  | { mode: 'create'; targetId?: undefined; initial?: ContentEditorInitial }
  | { mode: 'update'; targetId: string; initial?: ContentEditorInitial }

export function ContentEditor({ mode, targetId, initial }: Props) {
  const router = useRouter()
  const [type, setType] = useState<ContentType>(initial?.type ?? 'post')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [slug, setSlug] = useState(initial?.slug ?? '')
  const [summary, setSummary] = useState(initial?.summary ?? '')
  const [body, setBody] = useState(initial?.bodyMarkdown ?? '')
  const [status, setStatus] = useState<ContentStatus>(initial?.status ?? 'draft')
  const [scheduledFor, setScheduledFor] = useState(toDatetimeLocalValue(initial?.scheduledFor))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const pendingSelRef = useRef<{ start: number; end: number } | null>(null)

  // Aplica uma ação de formatação à seleção atual do textarea (toolbar/atalho).
  function applyAction(action: MarkdownAction): void {
    const ta = textareaRef.current
    // Lê o valor do próprio textarea (controlled → reflete o body renderizado);
    // evita qualquer closure obsoleto entre ações em sequência.
    const value = ta ? ta.value : body
    const start = ta ? ta.selectionStart : value.length
    const end = ta ? ta.selectionEnd : value.length
    const next = applyMarkdownAction(action, { value, start, end })
    pendingSelRef.current = { start: next.start, end: next.end }
    setBody(next.value)
  }

  // Reposiciona o cursor/seleção após uma ação (sincroniza o DOM imperativo
  // depois do re-render). Digitação não seta pendingSelRef → effect é no-op.
  useEffect(() => {
    const sel = pendingSelRef.current
    if (sel && textareaRef.current) {
      textareaRef.current.focus()
      textareaRef.current.setSelectionRange(sel.start, sel.end)
      pendingSelRef.current = null
    }
  }, [body])

  function handleKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>): void {
    if (!event.ctrlKey && !event.metaKey) return
    const shortcut: Record<string, MarkdownAction> = { b: 'bold', i: 'italic', k: 'link' }
    const action = shortcut[event.key.toLowerCase()]
    if (action) {
      event.preventDefault()
      applyAction(action)
    }
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setLoading(true)
    setError(null)

    const payload: Record<string, unknown> = {
      title: title.trim(),
      summary: summary.trim(),
      bodyMarkdown: body,
      status,
      // Só agendado carrega data; nos demais estados o backend zera o agendamento.
      scheduledFor: status === 'scheduled' ? scheduledFor : null,
    }
    // Slug vazio é omitido: no create o store deriva do título; no update,
    // enviar slug vazio o reescreveria para "item" (slugify('') === '').
    if (slug.trim() !== '') payload.slug = slug.trim()
    // O tipo só existe no create (o update do store não troca o tipo).
    if (mode === 'create') payload.type = type

    try {
      const result =
        mode === 'create'
          ? await postJson<{ message?: string }>('/api/portal/admin/content', payload)
          : await putJson<{ message?: string }>(
              `/api/portal/admin/content/${encodeURIComponent(targetId)}`,
              payload,
            )
      if (!result.ok) {
        setLoading(false)
        setError(result.data?.message ?? 'Não foi possível salvar o conteúdo.')
        return
      }
      router.push('/admin/content')
    } catch {
      setLoading(false)
      setError('Erro de rede.')
    }
  }

  // Só reparseia o Markdown quando o corpo muda — digitar em title/slug/summary
  // ou alternar loading não reexecuta o parse completo da pré-visualização.
  const previewHtml = useMemo(() => renderMarkdown(body), [body])

  return (
    <div className="content-editor">
      <form className="form-stack" onSubmit={submit} noValidate>
        {mode === 'create' ? (
          <label className="field">
            <span>Tipo</span>
            <select value={type} onChange={(e) => setType(e.target.value as ContentType)}>
              {TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="field">
          <span>Título</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label className="field">
          <span>Slug</span>
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="(em branco = derivado do título)"
          />
        </label>
        <label className="field">
          <span>Resumo</span>
          <input value={summary} onChange={(e) => setSummary(e.target.value)} />
        </label>
        <div className="field">
          <span className="field-label">Conteúdo</span>
          <MarkdownToolbar onAction={applyAction} disabled={loading} />
          <textarea
            ref={textareaRef}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={14}
            aria-label="Conteúdo (Markdown)"
          />
        </div>
        <label className="field">
          <span>Estado (moderação)</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as ContentStatus)}>
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        {status === 'scheduled' ? (
          <label className="field">
            <span>Publicar em</span>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              aria-label="Data e hora de publicação"
            />
          </label>
        ) : null}

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="button-row">
          <button
            className="button primary"
            type="submit"
            disabled={loading || title.trim() === '' || (status === 'scheduled' && scheduledFor === '')}
          >
            {loading ? 'Salvando…' : mode === 'create' ? 'Criar conteúdo' : 'Salvar alterações'}
          </button>
        </div>
      </form>

      <div className="content-preview">
        <p className="content-preview-label">Pré-visualização</p>
        {/* HTML vem de renderMarkdown (escapa toda a entrada e só emite tags
            seguras) — dangerouslySetInnerHTML é seguro por construção. */}
        <article className="content-prose" dangerouslySetInnerHTML={{ __html: previewHtml }} />
      </div>
    </div>
  )
}
