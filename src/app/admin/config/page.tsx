import { bffJson } from '@/lib/bffClient'
import type { AccountApprovalSettings } from '@/lib/adminSettingsStore'
import { RequireAccess } from '@/components/RequireAccess'
import { AccountSettingsForm } from '@/components/AccountSettingsForm'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Configurações' }

// Console admin — Configurações de conta (/admin/config). Mostra os
// account-settings de aprovação (registrationMode/verifyMail/notify) servidos
// por GET /api/portal/admin/modules. Read-only (a edição é um client component
// à parte). SMTP NÃO mora aqui — fica em env, por decisão de arquitetura.

export const dynamic = 'force-dynamic'

type AdminModulesPayload = {
  message: string
  activeLoginMode: string
  accountSettings: AccountApprovalSettings
}

const REGISTRATION_MODE_LABELS: Record<string, string> = {
  admin_only: 'Somente administradores criam contas',
  visitors: 'Visitantes podem se cadastrar',
  visitors_admin_approval: 'Cadastro com aprovação de administrador',
}

function ConfigHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Configurações de conta</h1>
      <p>Modo de cadastro, verificação de e-mail e notificações de aprovação.</p>
    </div>
  )
}

function yesNo(value: boolean): string {
  return value ? 'Sim' : 'Não'
}

export async function AdminConfigContent() {
  let payload: AdminModulesPayload
  try {
    const data = await bffJson<AdminModulesPayload>('/api/portal/admin/modules')
    payload = data
  } catch {
    return (
      <section className="page-stack">
        <ConfigHeading />
        <div className="status-panel danger" role="status">
          <strong>Configurações indisponíveis</strong>
          <p>Não foi possível carregar as configurações de conta agora. Tente novamente.</p>
        </div>
      </section>
    )
  }

  const { accountSettings } = payload
  return (
    <section className="page-stack">
      <ConfigHeading />

      <article className="status-panel" role="status">
        <strong>Aprovação de cadastro</strong>
        <dl className="api-card-meta">
          <dt>Modo de cadastro</dt>
          <dd>{REGISTRATION_MODE_LABELS[accountSettings.registrationMode] ?? accountSettings.registrationMode}</dd>
          <dt>Verificar e-mail</dt>
          <dd>{yesNo(accountSettings.verifyMail)}</dd>
          <dt>Notificar admin a cada cadastro</dt>
          <dd>{yesNo(accountSettings.notifyRegisterAdminCreated)}</dd>
          <dt>Modo de login ativo</dt>
          <dd>{payload.activeLoginMode}</dd>
        </dl>
      </article>

      <article className="status-panel" role="group" aria-label="Editar configurações de conta">
        <strong>Editar</strong>
        <AccountSettingsForm initial={accountSettings} />
      </article>

      <p className="form-hint">
        O envio de e-mails (SMTP) é configurado por variável de ambiente do servidor, não por esta tela.
      </p>
    </section>
  )
}

export default function AdminConfigPage() {
  return (
    <RequireAccess adminOnly>
      <AdminConfigContent />
    </RequireAccess>
  )
}
