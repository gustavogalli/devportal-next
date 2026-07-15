'use client'

import type { ComponentType } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { routePaths } from '@/lib/routePaths'
import SignOutButton from '@/components/SignOutButton'
import {
  ApisIcon,
  ApplicationsIcon,
  HelpIcon,
  ProductsIcon,
  ProfileIcon,
  TermsIcon,
  type IconProps,
} from '@/components/icons'

// Sidebar interna (telas logadas) — novo design "Dasa for Developers".
// Client Component (usa usePathname p/ destacar o link ativo). Recebe apenas
// isAdmin do Server Component pai (AuthAwareShell). O usuário é exibido no
// cabeçalho (avatar), não mais aqui.

type NavItem = { label: string; href: string; Icon: ComponentType<IconProps> }

const MAIN_NAV: NavItem[] = [
  { label: 'Produtos', href: routePaths.catalog, Icon: ProductsIcon },
  { label: 'Aplicações', href: routePaths.apps, Icon: ApplicationsIcon },
  { label: 'APIs', href: routePaths.apis, Icon: ApisIcon },
  { label: 'Perfil', href: routePaths.profile, Icon: ProfileIcon },
  { label: 'Termos', href: routePaths.terms, Icon: TermsIcon },
  { label: 'Ajuda', href: routePaths.faq, Icon: HelpIcon },
]

const ADMIN_NAV: NavItem[] = [
  { label: 'Visão Geral Admin', href: routePaths.admin, Icon: TermsIcon },
  { label: 'Catálogo Admin', href: '/admin/catalog', Icon: ProductsIcon },
  { label: 'Acesso de Parceiros', href: '/admin/partner-access', Icon: ProfileIcon },
]

type SidebarProps = { isAdmin: boolean }

export default function Sidebar({ isAdmin }: SidebarProps) {
  const pathname = usePathname()

  function isActive(href: string): boolean {
    return (
      pathname === href ||
      (href !== '/' && pathname !== null && pathname.startsWith(href + '/'))
    )
  }

  function renderItem({ label, href, Icon }: NavItem) {
    const active = isActive(href)
    return (
      <li key={href}>
        <Link
          href={href}
          className={`internal-nav-link${active ? ' active' : ''}`}
          aria-current={active ? 'page' : undefined}
        >
          <span className="internal-nav-icon" aria-hidden="true">
            <Icon size={18} />
          </span>
          <span>{label}</span>
        </Link>
      </li>
    )
  }

  return (
    <aside className="internal-sidebar" aria-label="Navegação principal">
      <nav className="internal-nav" aria-label="Menu">
        <p className="internal-nav-label">Menu</p>
        <ul className="internal-nav-list" role="list">
          {MAIN_NAV.map(renderItem)}
        </ul>

        {isAdmin && (
          <>
            <p className="internal-nav-label">Administração</p>
            <ul className="internal-nav-list" role="list">
              {ADMIN_NAV.map(renderItem)}
            </ul>
          </>
        )}
      </nav>

      <div className="internal-sidebar-footer">
        <SignOutButton />
      </div>
    </aside>
  )
}
