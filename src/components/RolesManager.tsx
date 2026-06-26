'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { postJson, putJson, deleteJson } from '@/lib/portalMutation'
import { permissionsByGroup } from '@/lib/access/permissions'
import type { Role } from '@/lib/access/rolesStore'

// Bloco 3 (papéis & permissões) — gerência de papéis (client). Cria papel custom,
// edita as permissões (checkboxes agrupadas) e exclui (não-sistema). O
// administrador tem as permissões travadas. Same-origin + XSRF; refresh no sucesso.

const BASE = '/api/portal/admin/roles'
const GROUPS = permissionsByGroup()

export function RolesManager({ roles }: { roles: Role[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [draftPerms, setDraftPerms] = useState<Set<string>>(new Set())
  const [newLabel, setNewLabel] = useState('')

  async function run(fn: () => Promise<{ ok: boolean; data: { message?: string } }>): Promise<boolean> {
    setBusy(true)
    setError(null)
    try {
      const { ok, data } = await fn()
      if (ok) router.refresh()
      else setError(data?.message ?? 'Operação falhou.')
      return ok
    } finally {
      setBusy(false)
    }
  }

  function startEdit(role: Role): void {
    setEditing(role.id)
    setDraftPerms(new Set(role.permissions))
  }

  function togglePerm(key: string): void {
    setDraftPerms((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  async function savePerms(role: Role): Promise<void> {
    const ok = await run(() =>
      putJson<{ message?: string }>(`${BASE}/${encodeURIComponent(role.id)}`, {
        permissions: [...draftPerms],
      }),
    )
    if (ok) setEditing(null)
  }

  async function createRole(e: FormEvent): Promise<void> {
    e.preventDefault()
    if (newLabel.trim() === '') return
    const ok = await run(() => postJson<{ message?: string }>(BASE, { label: newLabel.trim() }))
    if (ok) setNewLabel('')
  }

  async function removeRole(role: Role): Promise<void> {
    if (!window.confirm(`Excluir o papel "${role.label}"?`)) return
    await run(() => deleteJson<{ message?: string }>(`${BASE}/${encodeURIComponent(role.id)}`))
  }

  return (
    <div className="roles-manager">
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <form className="form-inline" onSubmit={createRole}>
        <input
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Novo papel"
          aria-label="Nome do novo papel"
        />
        <button className="button primary" type="submit" disabled={busy || newLabel.trim() === ''}>
          Criar papel
        </button>
      </form>

      <ul className="roles-list">
        {roles.map((role) => {
          const locked = role.machineName === 'administrator'
          return (
            <li key={role.id} className="role-card">
              <div className="role-head">
                <div>
                  <strong>{role.label}</strong> <span className="muted">/{role.machineName}</span>
                  {role.isSystem ? <span className="tag">sistema</span> : null}
                  <p className="muted">
                    {role.description || 'Sem descrição.'} · {role.permissions.length} permissões
                  </p>
                </div>
                <div className="button-row">
                  <button
                    type="button"
                    className="button ghost"
                    disabled={busy}
                    onClick={() => (editing === role.id ? setEditing(null) : startEdit(role))}
                  >
                    {editing === role.id ? 'Fechar' : 'Permissões'}
                  </button>
                  {!role.isSystem ? (
                    <button
                      type="button"
                      className="button danger"
                      disabled={busy}
                      onClick={() => removeRole(role)}
                      aria-label={`Excluir papel ${role.label}`}
                    >
                      Excluir
                    </button>
                  ) : null}
                </div>
              </div>

              {editing === role.id ? (
                <div className="role-perms">
                  {locked ? (
                    <p className="muted">O administrador mantém todas as permissões (travado).</p>
                  ) : null}
                  {GROUPS.map((group) => (
                    <fieldset key={group.group} className="perm-group" disabled={locked || busy}>
                      <legend>{group.group}</legend>
                      {group.permissions.map((perm) => (
                        <label key={perm.key} className="field-inline">
                          <input
                            type="checkbox"
                            checked={locked ? true : draftPerms.has(perm.key)}
                            onChange={() => togglePerm(perm.key)}
                          />
                          <span>{perm.label}</span>
                        </label>
                      ))}
                    </fieldset>
                  ))}
                  {!locked ? (
                    <button
                      type="button"
                      className="button primary"
                      disabled={busy}
                      onClick={() => savePerms(role)}
                    >
                      Salvar permissões
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
