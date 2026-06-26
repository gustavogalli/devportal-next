import type { ReactNode } from 'react'
import Link from 'next/link'
import { getServerSession } from '@/lib/serverSession'
import { routePaths } from '@/lib/routePaths'

// Phase 3 Wave 12 batch 4 (re)entregue 2026-06-19 — RequireAccess.
// Server Component wrapper que gateia conteúdo autenticado (e, com `adminOnly`,
// restrito a administradores). Reconstruído após a regressão de sync (sumiu
// com src/components/). Defense-in-depth: as rotas BFF já aplicam adminGate;
// este wrapper evita render de UI sensível e dá empty-state claro.
//
// Wave 11.1 (Phase 5) troca getServerSession pelo auth() do NextAuth — a
// interface ServerSession é estável, este componente não muda.

type RequireAccessProps = {
  children: ReactNode
  /** Quando true, exige role administrator (além de autenticação). */
  adminOnly?: boolean
}

export async function RequireAccess({
  children,
  adminOnly = false,
}: RequireAccessProps) {
  const session = await getServerSession()

  if (!session.authenticated) {
    return (
      <section className="page-stack">
        <div className="status-panel" role="status">
          <strong>Acesso restrito</strong>
          <p>Faça login para acessar esta área do portal.</p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  if (adminOnly && !session.isAdmin) {
    return (
      <section className="page-stack">
        <div className="status-panel warning" role="status">
          <strong>Permissão insuficiente</strong>
          <p>Esta área é restrita a administradores do Portal do Desenvolvedor.</p>
          <Link className="inline-link" href={routePaths.dashboard}>
            Voltar ao painel
          </Link>
        </div>
      </section>
    )
  }

  return <>{children}</>
}

export default RequireAccess
