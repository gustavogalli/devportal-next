import type { ReactNode } from 'react'
import Link from 'next/link'
import { getSession } from '@/lib/auth'
import { routePaths } from '@/lib/routePaths'
import Sidebar from '@/components/Sidebar'
import InternalHeader from '@/components/InternalHeader'
import InternalFooter from '@/components/InternalFooter'
import DasaLogoMark from '@/components/DasaLogoMark'

// Shell auth-aware extraído do root layout (auditoria Next 16 #36).
//
// Server Component async: lê a sessão via auth().
// - Autenticado (telas internas): chrome "Dasa for Developers" — InternalHeader
//   (logo + ajuda/notificações/avatar) + Sidebar (menu + logout) + InternalFooter,
//   com o conteúdo da rota no <main id="main-content">.
// - Público (deslogado): navbar Entrar/Cadastre-se + footer.
// O root layout o envolve em <Suspense>, então este await NÃO bloqueia o envio do
// <html>/<head>/<body> — o static shell vai no primeiro byte e este shell faz
// streaming quando auth() resolve.

export default async function AuthAwareShell({ children }: { children: ReactNode }) {
  const session = await getSession()
  const sessionUser = session?.user as
    | {
        firstName?: string | null
        lastName?: string | null
        email?: string | null
        roles?: string[]
      }
    | undefined

  const isAuthenticated = Boolean(sessionUser)
  const isAdmin = sessionUser?.roles?.includes('administrator') ?? false

  if (isAuthenticated && sessionUser) {
    const headerUser = {
      firstName: sessionUser.firstName ?? null,
      lastName: sessionUser.lastName ?? null,
      email: sessionUser.email ?? '',
    }

    return (
      <div className="internal-shell">
        <InternalHeader user={headerUser} />

        <div className="internal-body">
          <Sidebar isAdmin={isAdmin} />
          <div className="internal-main">
            <main className="internal-content" id="main-content" tabIndex={-1}>
              {children}
            </main>
            <InternalFooter />
          </div>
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
