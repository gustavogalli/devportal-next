import type { ReactNode } from 'react'
import Link from 'next/link'
import { auth } from '@/auth'
import { routePaths } from '@/lib/routePaths'
import Sidebar from '@/components/Sidebar'
import ThemeToggle from '@/components/ThemeToggle'
import SignOutButton from '@/components/SignOutButton'
import DasaLogoMark from '@/components/DasaLogoMark'

// Shell auth-aware extraído do root layout (auditoria Next 16 #36).
//
// Server Component async: lê a sessão via auth() → shell autenticado (sidebar +
// header com usuário) ou shell público (header Entrar/Criar conta + footer). O
// root layout o envolve em <Suspense>, então este await NÃO bloqueia mais o
// envio do <html>/<head>/<body> — o static shell vai no primeiro byte e este
// shell faz streaming quando auth() resolve. O markup interno é o mesmo de antes
// (movido 1:1 do layout): sem mudança visual, só o ponto de streaming.

export default async function AuthAwareShell({ children }: { children: ReactNode }) {
  const session = await auth()
  const sessionUser = session?.user as
    | { firstName?: string | null; email?: string | null; roles?: string[] }
    | undefined

  const isAuthenticated = Boolean(sessionUser)
  const isAdmin = sessionUser?.roles?.includes('administrator') ?? false

  const sidebarUser = isAuthenticated
    ? {
        firstName: sessionUser?.firstName ?? null,
        email: sessionUser?.email ?? '',
      }
    : null

  if (isAuthenticated && sidebarUser) {
    return (
      <div className="site-shell site-shell--auth">
        <header className="site-header" role="banner">
          <Link href={routePaths.home} className="brand" aria-label="Developer Portal DASA">
            <span className="brand-mark" aria-hidden="true">D</span>
            <span className="brand-text">
              <strong>Developer Portal</strong>
              <small>Dasa × Apigee</small>
            </span>
          </Link>

          <div className="header-user">
            <ThemeToggle />
            <span className="header-user-name" aria-label="Usuário logado">
              {sidebarUser.firstName ?? sidebarUser.email}
            </span>
            <SignOutButton />
          </div>
        </header>

        <div className="shell-body">
          <Sidebar user={sidebarUser} isAdmin={isAdmin} />
          <main className="page-frame" id="main-content" tabIndex={-1}>
            {children}
          </main>
        </div>
      </div>
    )
  }

  // Shell público (não autenticado)
  return (
    <div className="site-shell">
      <header className="site-navbar" role="banner">
        <div className="site-navbar-inner">
          <Link href={routePaths.home} className="navbar-brand" aria-label="Dasa for Developers">
            <span className="navbar-logo" aria-hidden="true">
              <DasaLogoMark />
            </span>
            Dasa for Developers
          </Link>

          <nav className="navbar-nav" aria-label="Navegação principal">
            <Link href="/apis">APIs</Link>
            <Link href="/docs">Documentação</Link>
            <Link href="/guias">Guias</Link>
            <Link href="/faq">FAQ</Link>
            <Link href={routePaths.search}>Buscar</Link>
          </nav>

          <div className="navbar-actions">
            <Link href={routePaths.signUp} className="button outline">
              Cadastre-se
            </Link>
            <Link href={routePaths.signIn} className="button primary">
              Entrar
            </Link>
          </div>
        </div>
      </header>

      <main className="page-frame" id="main-content" tabIndex={-1}>
        {children}
      </main>

      <footer className="site-footer" role="contentinfo">
        <div>
          <strong>Developer Portal DASA</strong>
          <p>Catálogo de APIs, apps, credenciais e sandbox sobre o Apigee HML.</p>
        </div>
        <div>
          <strong>Stack</strong>
          <p>Next.js + Node BFF na VM HML. O Apigee provê o runtime de APIs.</p>
        </div>
      </footer>
    </div>
  )
}
