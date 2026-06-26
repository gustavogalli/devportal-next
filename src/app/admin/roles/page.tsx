import type { Metadata } from 'next'
import { bffJson } from '@/lib/bffClient'
import type { Role } from '@/lib/access/rolesStore'
import { RequireAccess } from '@/components/RequireAccess'
import { RolesManager } from '@/components/RolesManager'

export const metadata: Metadata = { title: 'Papéis e permissões' }

// Bloco 3 (papéis & permissões) — Admin Papéis (/admin/roles). Carrega os papéis
// via o BFF admin e entrega ao RolesManager (client). default = RequireAccess.

export const dynamic = 'force-dynamic'

function RolesHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Papéis e permissões</h1>
      <p>
        Defina papéis e as permissões que cada um concede no portal. A atribuição de
        papéis a usuários é feita em <strong>Pessoas</strong>.
      </p>
    </div>
  )
}

export async function AdminRolesContent() {
  let roles: Role[]
  try {
    const data = await bffJson<{ roles: Role[] }>('/api/portal/admin/roles')
    roles = data.roles
  } catch {
    return (
      <section className="page-stack">
        <RolesHeading />
        <div className="status-panel danger" role="status">
          <strong>Papéis indisponíveis</strong>
          <p>Não foi possível carregar os papéis agora. Tente novamente.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <RolesHeading />
      <RolesManager roles={roles} />
    </section>
  )
}

export default function AdminRolesPage() {
  return (
    <RequireAccess adminOnly>
      <AdminRolesContent />
    </RequireAccess>
  )
}
