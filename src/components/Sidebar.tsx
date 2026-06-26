'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { routePaths } from '@/lib/routePaths'

// Phase 5 — Sidebar.
// Client Component (usa usePathname para destacar link ativo).
// Recebe user + isAdmin do Server Component pai (layout.tsx) que leu a sessão.

type SidebarUser = {
  firstName: string | null
  email: string
}

type SidebarProps = {
  user: SidebarUser
  isAdmin: boolean
}

type NavItem = { label: string; href: string }

const MAIN_NAV: NavItem[] = [
  { label: 'Painel', href: routePaths.dashboard },
  { label: 'Buscar', href: routePaths.search },
  { label: 'Catálogo de APIs', href: routePaths.apis },
  { label: 'Meus Apps', href: routePaths.apps },
  { label: 'Produtos', href: routePaths.products },
  { label: 'Perfil', href: routePaths.profile },
]

const ADMIN_NAV: NavItem[] = [
  { label: 'Visão Geral Admin', href: routePaths.admin },
  { label: 'Catálogo Admin', href: '/admin/catalog' },
  { label: 'Acesso de Parceiros', href: '/admin/partner-access' },
]

export default function Sidebar({ user, isAdmin }: SidebarProps) {
  const pathname = usePathname()

  function navLinkClass(href: string): string {
    const isActive = pathname === href || (href !== '/' && pathname !== null && pathname.startsWith(href + '/'))
    return `sidebar-nav-link${isActive ? ' active' : ''}`
  }

  const displayName = user.firstName ?? user.email

  return (
    <aside className="site-sidebar" aria-label="Navegação principal">
      <div className="sidebar-user">
        <span className="sidebar-user-name">{displayName}</span>
      </div>

      <nav aria-label="Menu">
        <ul className="sidebar-nav" role="list">
          {MAIN_NAV.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className={navLinkClass(item.href)}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>

        {isAdmin && (
          <>
            <p className="sidebar-section-label">Administração</p>
            <ul className="sidebar-nav" role="list">
              {ADMIN_NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className={navLinkClass(item.href)}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </nav>
    </aside>
  )
}
