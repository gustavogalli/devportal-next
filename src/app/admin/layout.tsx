import type { ReactNode } from 'react'
import { getServerSession } from '@/lib/serverSession'
import { AdminNav } from '@/components/AdminNav'
import { AdminBreadcrumb } from '@/components/AdminBreadcrumb'
import type { Metadata } from 'next'

// Metadata das rotas admin (auditoria Next 16 #114): título de aba distinto por
// página via template "Admin · %s". As páginas filhas exportam só o segmento
// curto (ex.: 'Catálogo' → "Admin · Catálogo — Portal…"). Páginas sem título
// próprio usam o `default`. O admin é noindex (robots), então é DX/navegação.
export const metadata: Metadata = {
  title: {
    default: 'Administração — Portal do Desenvolvedor DASA',
    template: 'Admin · %s — Portal do Desenvolvedor DASA',
  },
}

// Layout administrativo (Front-3). Envolve todas as rotas /admin/* com a camada
// de navegação da doc oficial Drupal (sidebar + busca + quick actions +
// favoritos + breadcrumb). O chrome admin só aparece para administradores; as
// páginas mantêm o próprio <RequireAccess adminOnly> (defesa em camadas) e
// renderizam o guard de acesso para não-admins, sem expor a navegação.

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession()

  if (!session.authenticated || !session.isAdmin) {
    return <>{children}</>
  }

  return (
    <div className="admin-shell">
      <AdminNav />
      <div className="admin-main">
        <AdminBreadcrumb />
        {children}
      </div>
    </div>
  )
}
