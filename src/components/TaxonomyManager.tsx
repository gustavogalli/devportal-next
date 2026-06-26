'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { postJson, putJson, deleteJson } from '@/lib/portalMutation'
import { buildTermTree, type TermNode } from '@/lib/taxonomy/tree'
import type { Term, Vocabulary } from '@/lib/taxonomy/store'

// Bloco 2 (taxonomia) — gerência de vocabulários + termos hierárquicos (client).
// Cria/edita/exclui vocabulários e termos (com mover na hierarquia) via as rotas
// admin (same-origin + XSRF). Recarrega no sucesso.

const VOCAB_BASE = '/api/portal/admin/taxonomy/vocabularies'
const TERM_BASE = '/api/portal/admin/taxonomy/terms'

export function TaxonomyManager({
  vocabularies,
  terms,
}: {
  vocabularies: Vocabulary[]
  terms: Term[]
}) {
  const router = useRouter()
  const [selectedVocab, setSelectedVocab] = useState<string>(vocabularies[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Forms de criação.
  const [newVocab, setNewVocab] = useState('')
  const [newTermName, setNewTermName] = useState('')
  const [newTermParent, setNewTermParent] = useState('')

  const vocabTerms = useMemo(
    () => terms.filter((t) => t.vocabularyId === selectedVocab),
    [terms, selectedVocab],
  )
  const tree = useMemo(() => buildTermTree(vocabTerms), [vocabTerms])

  async function run(fn: () => Promise<{ ok: boolean; data: { message?: string } }>): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const { ok, data } = await fn()
      if (ok) router.refresh()
      else setError(data?.message ?? 'Operação falhou.')
    } finally {
      setBusy(false)
    }
  }

  async function createVocab(e: FormEvent): Promise<void> {
    e.preventDefault()
    if (newVocab.trim() === '') return
    await run(() => postJson<{ message?: string }>(VOCAB_BASE, { label: newVocab.trim() }))
    setNewVocab('')
  }

  async function removeVocab(id: string): Promise<void> {
    if (!window.confirm('Excluir este vocabulário e todos os seus termos?')) return
    await run(() => deleteJson<{ message?: string }>(`${VOCAB_BASE}/${encodeURIComponent(id)}`))
    if (id === selectedVocab) setSelectedVocab(vocabularies.find((v) => v.id !== id)?.id ?? '')
  }

  async function createTerm(e: FormEvent): Promise<void> {
    e.preventDefault()
    if (newTermName.trim() === '' || selectedVocab === '') return
    await run(() =>
      postJson<{ message?: string }>(TERM_BASE, {
        vocabularyId: selectedVocab,
        name: newTermName.trim(),
        ...(newTermParent ? { parentId: newTermParent } : {}),
      }),
    )
    setNewTermName('')
    setNewTermParent('')
  }

  async function removeTerm(id: string): Promise<void> {
    if (!window.confirm('Excluir este termo? Os subtermos sobem para o nível do pai.')) return
    await run(() => deleteJson<{ message?: string }>(`${TERM_BASE}/${encodeURIComponent(id)}`))
  }

  async function moveTerm(id: string, parentId: string | null): Promise<void> {
    await run(() => putJson<{ message?: string }>(`${TERM_BASE}/${encodeURIComponent(id)}`, { parentId }))
  }

  return (
    <div className="taxonomy-manager">
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="taxonomy-columns">
        <section className="taxonomy-vocabs" aria-label="Vocabulários">
          <h2>Vocabulários</h2>
          <ul className="taxonomy-vocab-list">
            {vocabularies.map((v) => (
              <li key={v.id} className={v.id === selectedVocab ? 'is-active' : ''}>
                <button type="button" className="taxonomy-vocab-pick" onClick={() => setSelectedVocab(v.id)}>
                  {v.label}
                </button>
                <button
                  type="button"
                  className="button danger"
                  disabled={busy}
                  onClick={() => removeVocab(v.id)}
                  aria-label={`Excluir vocabulário ${v.label}`}
                >
                  Excluir
                </button>
              </li>
            ))}
          </ul>
          <form className="form-inline" onSubmit={createVocab}>
            <input
              value={newVocab}
              onChange={(e) => setNewVocab(e.target.value)}
              placeholder="Novo vocabulário"
              aria-label="Nome do novo vocabulário"
            />
            <button className="button primary" type="submit" disabled={busy || newVocab.trim() === ''}>
              Adicionar
            </button>
          </form>
        </section>

        <section className="taxonomy-terms" aria-label="Termos">
          <h2>Termos {selectedVocab ? '' : '(selecione um vocabulário)'}</h2>
          {selectedVocab ? (
            <>
              {tree.length === 0 ? (
                <p className="muted">Nenhum termo ainda neste vocabulário.</p>
              ) : (
                <ul className="taxonomy-tree">
                  {tree.map((node) => (
                    <TermBranch
                      key={node.id}
                      node={node}
                      depth={0}
                      busy={busy}
                      onRemove={removeTerm}
                      onMoveToRoot={(id) => moveTerm(id, null)}
                    />
                  ))}
                </ul>
              )}
              <form className="form-inline" onSubmit={createTerm}>
                <input
                  value={newTermName}
                  onChange={(e) => setNewTermName(e.target.value)}
                  placeholder="Novo termo"
                  aria-label="Nome do novo termo"
                />
                <select
                  value={newTermParent}
                  onChange={(e) => setNewTermParent(e.target.value)}
                  aria-label="Termo-pai (opcional)"
                >
                  <option value="">— sem pai (raiz) —</option>
                  {vocabTerms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button className="button primary" type="submit" disabled={busy || newTermName.trim() === ''}>
                  Adicionar termo
                </button>
              </form>
            </>
          ) : (
            <p className="muted">Crie ou selecione um vocabulário para gerenciar seus termos.</p>
          )}
        </section>
      </div>
    </div>
  )
}

function TermBranch({
  node,
  depth,
  busy,
  onRemove,
  onMoveToRoot,
}: {
  node: TermNode
  depth: number
  busy: boolean
  onRemove: (id: string) => void
  onMoveToRoot: (id: string) => void
}) {
  return (
    <li className="taxonomy-term" style={{ marginLeft: depth * 16 }}>
      <span className="taxonomy-term-name">{node.name}</span>
      <span className="muted">/{node.slug}</span>
      <span className="taxonomy-term-actions">
        {node.parentId ? (
          <button type="button" className="button ghost" disabled={busy} onClick={() => onMoveToRoot(node.id)}>
            Promover a raiz
          </button>
        ) : null}
        <button
          type="button"
          className="button danger"
          disabled={busy}
          onClick={() => onRemove(node.id)}
          aria-label={`Excluir termo ${node.name}`}
        >
          Excluir
        </button>
      </span>
      {node.children.length > 0 ? (
        <ul className="taxonomy-tree">
          {node.children.map((child) => (
            <TermBranch
              key={child.id}
              node={child}
              depth={depth + 1}
              busy={busy}
              onRemove={onRemove}
              onMoveToRoot={onMoveToRoot}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}
