import Link from 'next/link'
import { auth } from '@/auth'
import { routePaths } from '@/lib/routePaths'

// Phase 5 — HomeGate.
// Async Server Component: exibe banner "bem-vindo de volta" para users
// autenticados na home page. Retorna null para não autenticados
// (home pública renderiza normalmente abaixo).

export async function HomeGate() {
  const session = await auth()
  if (!session?.user) return null

  const user = session.user as {
    firstName?: string | null
    email?: string | null
  }
  const displayName = user.firstName ?? user.email ?? 'você'

  return (
    <section className="home-gate-banner" aria-label="Acesso rápido">
      <div className="home-gate-content">
        <p className="home-gate-greeting">
          Bem-vindo de volta, <strong>{displayName}</strong>!
        </p>
        <div className="button-row">
          <Link href={routePaths.dashboard} className="button primary">
            Ir para o painel
          </Link>
          <Link href={routePaths.apis} className="button ghost">
            Ver catálogo de APIs
          </Link>
        </div>
      </div>
    </section>
  )
}

export default HomeGate
