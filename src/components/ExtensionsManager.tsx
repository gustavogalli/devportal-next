'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { postJson } from '@/lib/portalMutation'
import type { ModuleState } from '@/lib/modules/store'

// Bloco 3 (extensões/módulos) — visão "Extend" (client). Liga/desliga as
// capacidades opcionais do portal; módulos essenciais (core) ficam travados em
// "ativo". Same-origin + XSRF; refresh no sucesso.

const BASE = '/api/portal/admin/extensions'

function byCategory(modules: ModuleState[]): { category: string; modules: ModuleState[] }[] {
  const groups: { category: string; modules: ModuleState[] }[] = []
  for (const mod of modules) {
    let bucket = groups.find((g) => g.category === mod.category)
    if (!bucket) {
      bucket = { category: mod.category, modules: [] }
      groups.push(bucket)
    }
    bucket.modules.push(mod)
  }
  return groups
}

export function ExtensionsManager({ modules }: { modules: ModuleState[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle(machineName: string, enabled: boolean): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const { ok, data } = await postJson<{ message?: string }>(BASE, { machineName, enabled })
      if (ok) router.refresh()
      else setError(data?.message ?? 'Não foi possível atualizar o módulo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="extensions-manager">
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      {byCategory(modules).map((group) => (
        <section key={group.category} className="extension-group" aria-label={group.category}>
          <h2>{group.category}</h2>
          <ul className="extension-list">
            {group.modules.map((mod) => (
              <li key={mod.machineName} className="extension-card">
                <div>
                  <strong>{mod.label}</strong>
                  {mod.core ? <span className="tag">essencial</span> : null}
                  <p className="muted">{mod.description}</p>
                </div>
                <label className="field-inline extension-toggle">
                  <input
                    type="checkbox"
                    checked={mod.enabled}
                    disabled={busy || mod.core}
                    onChange={(e) => toggle(mod.machineName, e.target.checked)}
                    aria-label={`${mod.enabled ? 'Desativar' : 'Ativar'} ${mod.label}`}
                  />
                  <span>{mod.enabled ? 'Ativo' : 'Inativo'}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
