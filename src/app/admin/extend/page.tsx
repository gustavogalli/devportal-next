import type { Metadata } from 'next'
import { bffJson } from '@/lib/bffClient'
import type { ModuleState } from '@/lib/modules/store'
import { RequireAccess } from '@/components/RequireAccess'
import { ExtensionsManager } from '@/components/ExtensionsManager'

export const metadata: Metadata = { title: 'Extensões' }

// Bloco 3 (extensões/módulos) — Admin Extensões (/admin/extend), visão "Extend".
// Carrega as capacidades via o BFF admin e entrega ao ExtensionsManager (client).

export const dynamic = 'force-dynamic'

function ExtendHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Extensões</h1>
      <p>Ligue ou desligue as capacidades do portal. Módulos essenciais ficam sempre ativos.</p>
    </div>
  )
}

export async function AdminExtendContent() {
  let modules: ModuleState[]
  try {
    const data = await bffJson<{ modules: ModuleState[] }>('/api/portal/admin/extensions')
    modules = data.modules
  } catch {
    return (
      <section className="page-stack">
        <ExtendHeading />
        <div className="status-panel danger" role="status">
          <strong>Extensões indisponíveis</strong>
          <p>Não foi possível carregar as extensões agora. Tente novamente.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <ExtendHeading />
      <ExtensionsManager modules={modules} />
    </section>
  )
}

export default function AdminExtendPage() {
  return (
    <RequireAccess adminOnly>
      <AdminExtendContent />
    </RequireAccess>
  )
}
