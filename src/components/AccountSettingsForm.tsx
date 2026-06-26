'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { postJson } from '@/lib/portalMutation'
// Apenas tipos: import de runtime de adminSettingsStore puxaria @/db (mysql2)
// para o bundle client. Os tipos são apagados na compilação.
import type { AccountApprovalSettings, RegistrationMode } from '@/lib/adminSettingsStore'

// Form de salvar os account-settings de aprovação (registrationMode/verifyMail/
// notifyRegisterAdminCreated) → POST /api/portal/admin/modules. A validação
// canônica (Zod) roda no backend; um payload inválido volta 422 e a mensagem é
// exibida aqui. SMTP NÃO mora aqui — fica em env.

// Rótulos curtos das opções do select — distintos dos rótulos da tela de
// leitura (acima na página) para não ambiguar a árvore de acessibilidade.
// Lista local de modos (mesmos valores de REGISTRATION_MODES) para evitar o
// import de runtime do store, que carregaria o driver de banco no client.
const MODE_OPTIONS: ReadonlyArray<{ value: RegistrationMode; label: string }> = [
  { value: 'admin_only', label: 'Somente admin' },
  { value: 'visitors', label: 'Visitantes' },
  { value: 'visitors_admin_approval', label: 'Visitantes + aprovação' },
]

export function AccountSettingsForm({ initial }: { initial: AccountApprovalSettings }) {
  const router = useRouter()
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>(initial.registrationMode)
  const [verifyMail, setVerifyMail] = useState(initial.verifyMail)
  const [notify, setNotify] = useState(initial.notifyRegisterAdminCreated)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setLoading(true)
    setError(null)
    setSaved(false)
    const payload = {
      accountSettings: {
        registrationMode,
        verifyMail,
        notifyRegisterAdminCreated: notify,
      },
    }
    try {
      const { ok, data } = await postJson<{ message?: string }>('/api/portal/admin/modules', payload)
      setLoading(false)
      if (!ok) {
        setError(data?.message ?? 'Não foi possível salvar as configurações.')
        return
      }
      setSaved(true)
      router.refresh()
    } catch {
      setLoading(false)
      setError('Erro de rede.')
    }
  }

  return (
    <form className="form-stack" onSubmit={submit} noValidate aria-label="Editar configurações de conta">
      <label className="field">
        <span>Modo de cadastro de contas</span>
        <select
          value={registrationMode}
          onChange={(e) => setRegistrationMode(e.target.value as RegistrationMode)}
        >
          {MODE_OPTIONS.map((mode) => (
            <option key={mode.value} value={mode.value}>
              {mode.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field-inline">
        <input type="checkbox" checked={verifyMail} onChange={(e) => setVerifyMail(e.target.checked)} />
        <span>Verificar e-mail antes de ativar a conta</span>
      </label>
      <label className="field-inline">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        <span>Notificar admin a cada novo cadastro</span>
      </label>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="form-success" role="status">
          Configurações salvas.
        </p>
      ) : null}

      <div className="button-row">
        <button className="button primary" type="submit" disabled={loading}>
          {loading ? 'Salvando…' : 'Salvar configurações'}
        </button>
      </div>
    </form>
  )
}
