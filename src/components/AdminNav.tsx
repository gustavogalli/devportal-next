'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

// Navegação administrativa (Front-3) — traduz para Next.js os padrões da
// documentação oficial do Drupal (Navigation Module / Gin / Claro):
// sidebar vertical colapsável, busca administrativa, quick actions, favoritos e
// drawers por área (details/summary). As mutações continuam nas páginas
// (admin-gated no BFF); aqui é só navegação/produtividade.

type AdminNavItem = { label: string; href: string; description: string; area: string }

const ADMIN_NAV: AdminNavItem[] = [
  { label: 'Visão geral', href: '/admin', description: 'Métricas e cobertura do catálogo', area: 'Visão geral' },
  { label: 'Catálogo de API', href: '/admin/catalog', description: 'Criar e editar API Docs com quality gate', area: 'Conteúdo' },
  { label: 'Conteúdo', href: '/admin/content', description: 'Páginas, posts, documentação e FAQ em Markdown', area: 'Conteúdo' },
  { label: 'Taxonomia', href: '/admin/taxonomy', description: 'Vocabulários e termos hierárquicos (categorias)', area: 'Conteúdo' },
  { label: 'Acesso de parceiros', href: '/admin/partner-access', description: 'Matriz domínio/grupo e aprovações pendentes', area: 'Pessoas' },
  { label: 'Pessoas', href: '/admin/users', description: 'Usuários, papéis, aprovar/bloquear/desbloquear', area: 'Pessoas' },
  { label: 'Papéis e permissões', href: '/admin/roles', description: 'Definições de papéis e o que cada um pode fazer', area: 'Pessoas' },
  { label: 'Extensões', href: '/admin/extend', description: 'Ligar/desligar capacidades do portal (Extend)', area: 'Configuração' },
  { label: 'Configurações', href: '/admin/config', description: 'Modo de registro, verificação e notificações', area: 'Configuração' },
  { label: 'Platform Sync', href: '/admin/platform-sync', description: 'Inventário, drift, quality gates e discovery', area: 'Relatórios' },
]

const QUICK_ACTIONS: AdminNavItem[] = [
  { label: 'Novo API Doc', href: '/admin/catalog/new', description: 'Criar uma nova API no catálogo', area: 'Ações' },
  { label: 'Novo conteúdo', href: '/admin/content/new', description: 'Criar página, post, doc ou FAQ', area: 'Ações' },
  { label: 'Aprovações', href: '/admin/partner-access', description: 'Revisar cadastros pendentes', area: 'Ações' },
  { label: 'Pessoas', href: '/admin/users', description: 'Gerenciar desenvolvedores', area: 'Ações' },
]

const AREA_ORDER = ['Visão geral', 'Conteúdo', 'Pessoas', 'Configuração', 'Relatórios']
const FAVORITES_KEY = 'dasa-admin-favorites'
const COLLAPSED_KEY = 'dasa-admin-nav-collapsed'

function matches(item: AdminNavItem, query: string): boolean {
  if (!query) return true
  const q = query.toLowerCase()
  return (
    item.label.toLowerCase().includes(q) ||
    item.description.toLowerCase().includes(q) ||
    item.area.toLowerCase().includes(q) ||
    item.href.toLowerCase().includes(q)
  )
}

export function AdminNav() {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState<string[]>([])

  // Hidrata preferências do localStorage após o mount. Sync pós-hidratação
  // INTENCIONAL: o SSR renderiza os defaults e só aqui, após o mount, lemos as
  // preferências salvas — evita hydration mismatch. O setState síncrono no
  // effect é o padrão correto para este caso (mesmo precedente do ThemeToggle),
  // então a regra é suprimida deliberadamente.
  useEffect(() => {
    try {
      const favRaw = window.localStorage.getItem(FAVORITES_KEY)
      if (favRaw) {
        const parsed = JSON.parse(favRaw) as unknown
        if (Array.isArray(parsed)) {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setFavorites(parsed.filter((v): v is string => typeof v === 'string'))
        }
      }
      setCollapsed(window.localStorage.getItem(COLLAPSED_KEY) === '1')
    } catch {
      /* localStorage indisponível — segue com defaults. */
    }
  }, [])

  function persistFavorites(next: string[]): void {
    setFavorites(next)
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }

  function toggleFavorite(href: string): void {
    persistFavorites(favorites.includes(href) ? favorites.filter((h) => h !== href) : [...favorites, href])
  }

  function toggleCollapsed(): void {
    const next = !collapsed
    setCollapsed(next)
    try {
      window.localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  function isActive(href: string): boolean {
    if (!pathname) return false
    return pathname === href || (href !== '/admin' && pathname.startsWith(href + '/')) || (href === '/admin' && pathname === '/admin')
  }

  const filtered = useMemo(() => ADMIN_NAV.filter((item) => matches(item, query)), [query])

  const favoriteItems = ADMIN_NAV.filter((item) => favorites.includes(item.href))

  // Agrupa por área na ordem canônica (drawers). Só com busca vazia.
  const grouped = useMemo(() => {
    const byArea = new Map<string, AdminNavItem[]>()
    for (const item of filtered) {
      const list = byArea.get(item.area) ?? []
      list.push(item)
      byArea.set(item.area, list)
    }
    return AREA_ORDER.filter((a) => byArea.has(a)).map((area) => ({ area, items: byArea.get(area) ?? [] }))
  }, [filtered])

  function NavLink({ item }: { item: AdminNavItem }) {
    const active = isActive(item.href)
    return (
      <div className={`admin-nav-link-row${active ? ' active' : ''}`}>
        <Link href={item.href} className="admin-nav-link" aria-current={active ? 'page' : undefined}>
          {item.label}
        </Link>
        <button
          type="button"
          className="admin-nav-fav"
          aria-pressed={favorites.includes(item.href)}
          aria-label={
            favorites.includes(item.href)
              ? `Remover ${item.label} dos favoritos`
              : `Adicionar ${item.label} aos favoritos`
          }
          onClick={() => toggleFavorite(item.href)}
        >
          {favorites.includes(item.href) ? '★' : '☆'}
        </button>
      </div>
    )
  }

  if (collapsed) {
    return (
      <aside className="admin-nav admin-nav--collapsed" aria-label="Navegação administrativa">
        <button type="button" className="button ghost admin-nav-toggle" onClick={toggleCollapsed} aria-label="Expandir navegação">
          ☰
        </button>
      </aside>
    )
  }

  return (
    <aside className="admin-nav" aria-label="Navegação administrativa">
      <div className="admin-nav-header">
        <span className="admin-nav-title">Administração</span>
        <button type="button" className="button ghost admin-nav-toggle" onClick={toggleCollapsed} aria-label="Recolher navegação">
          ⟨
        </button>
      </div>

      <div className="field admin-nav-search">
        <label htmlFor="admin-nav-search" className="sr-only">
          Buscar na administração
        </label>
        <input
          id="admin-nav-search"
          type="search"
          placeholder="Buscar…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <nav className="admin-nav-quick" aria-label="Ações rápidas">
        <p className="admin-nav-group-label">Ações rápidas</p>
        <ul role="list">
          {QUICK_ACTIONS.map((action) => (
            <li key={action.href + action.label}>
              <Link href={action.href} className="admin-nav-quick-link">
                + {action.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {favoriteItems.length > 0 && !query ? (
        <nav className="admin-nav-favorites" aria-label="Favoritos">
          <p className="admin-nav-group-label">Favoritos</p>
          {favoriteItems.map((item) => (
            <NavLink key={`fav-${item.href}`} item={item} />
          ))}
        </nav>
      ) : null}

      <nav className="admin-nav-tree" aria-label="Áreas administrativas">
        {query ? (
          filtered.length > 0 ? (
            filtered.map((item) => <NavLink key={item.href} item={item} />)
          ) : (
            <p className="form-hint">Nenhuma área encontrada.</p>
          )
        ) : (
          grouped.map((group) => (
            <details key={group.area} className="admin-nav-drawer" open>
              <summary>{group.area}</summary>
              {group.items.map((item) => (
                <NavLink key={item.href} item={item} />
              ))}
            </details>
          ))
        )}
      </nav>
    </aside>
  )
}
