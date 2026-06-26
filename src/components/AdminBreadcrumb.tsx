'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

// Breadcrumb administrativo (Front-3) — trilha de navegação por contexto,
// padrão do admin Drupal (Claro/Gin). Deriva os segmentos do pathname e usa
// rótulos legíveis; o último segmento é a página atual (sem link).

const SEGMENT_LABELS: Record<string, string> = {
  admin: 'Administração',
  catalog: 'Catálogo de API',
  new: 'Novo',
  edit: 'Editar',
  config: 'Configurações',
  'partner-access': 'Acesso de parceiros',
  'platform-sync': 'Platform Sync',
  users: 'Pessoas',
}

function labelFor(segment: string): string {
  return SEGMENT_LABELS[segment] ?? segment
}

type Crumb = { label: string; href: string }

export function AdminBreadcrumb() {
  const pathname = usePathname()
  if (!pathname) return null

  const segments = pathname.split('/').filter(Boolean)
  if (segments.length === 0 || segments[0] !== 'admin') return null

  const crumbs: Crumb[] = []
  let href = ''
  for (const segment of segments) {
    href += `/${segment}`
    crumbs.push({ label: labelFor(segment), href })
  }

  return (
    <nav className="admin-breadcrumb" aria-label="Trilha de navegação">
      <ol role="list">
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1
          return (
            <li key={crumb.href}>
              {isLast ? (
                <span aria-current="page">{crumb.label}</span>
              ) : (
                <Link href={crumb.href}>{crumb.label}</Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
