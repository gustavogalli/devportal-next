import type { Metadata } from 'next'
import Link from 'next/link'
import { bffJson } from '@/lib/bffClient'
import type { Profile } from '@/lib/profileService'
import { routePaths } from '@/lib/routePaths'

export const metadata: Metadata = {
  title: 'Meu perfil',
  description: 'Sua identidade, papéis e acesso no Portal do Desenvolvedor DASA.',
}

// Phase 3 Wave 12 batch 4 (re)entregue 2026-06-19 — Profile (/profile).
// Async Server Component → bffJson('/api/portal/profile', { allowUnauthenticated }).
// Identidade do usuário + papéis + developerId + contagem de apps + acesso de
// parceiro.
//
// Defesas portadas dos reviews anteriores:
// - APPCOUNT-0: appCount é número — renderizar SEMPRE o valor (inclusive 0).
//   Nunca `appCount ? X : Y` (esconderia o zero).

export const dynamic = 'force-dynamic'

function ProfileHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Conta</span>
      <h1>Seu perfil</h1>
      <p>Seus dados de acesso, papéis e o controle de acesso por parceiro.</p>
    </div>
  )
}

function initialOf(displayName: string): string {
  return displayName.trim().charAt(0).toUpperCase() || '?'
}

export default async function ProfilePage() {
  let data: Profile | null = null
  try {
    data = await bffJson<Profile | null>('/api/portal/profile', {
      allowUnauthenticated: true,
    })
  } catch {
    return (
      <section className="page-stack">
        <ProfileHeading />
        <div className="status-panel danger" role="status">
          <strong>Perfil indisponível</strong>
          <p>Não foi possível carregar seu perfil agora. Tente novamente em instantes.</p>
        </div>
      </section>
    )
  }

  if (!data) {
    return (
      <section className="page-stack">
        <ProfileHeading />
        <div className="status-panel" role="status">
          <strong>Entre para ver seu perfil</strong>
          <p>Faça login para ver seus dados de conta, papéis e apps.</p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  const { displayName, email, username, roles, developerId, appCount, partnerAccess } = data

  return (
    <section className="page-stack">
      <ProfileHeading />

      <article className="api-card">
        <div className="tag-row" aria-label="Identidade">
          <span className="brand-mark" aria-hidden="true">
            {initialOf(displayName)}
          </span>
          <div>
            <h2>{displayName}</h2>
            <p>{email}</p>
          </div>
        </div>

        <dl className="api-card-meta">
          <dt>Usuário</dt>
          <dd>{username}</dd>
          <dt>Papéis</dt>
          <dd>{roles.length > 0 ? roles.join(', ') : '—'}</dd>
          <dt>Developer ID</dt>
          <dd>{developerId || '—'}</dd>
          <dt>Apps registrados</dt>
          <dd>{appCount}</dd>
        </dl>
      </article>

      <div className="status-panel" role="status" aria-label="Acesso de parceiro">
        <strong>Acesso de parceiro</strong>
        <dl className="api-card-meta">
          <dt>Parceiro</dt>
          <dd>{partnerAccess?.partnerLabel || '—'}</dd>
          <dt>Domínio</dt>
          <dd>{partnerAccess?.domain || '—'}</dd>
          <dt>Grupo</dt>
          <dd>{partnerAccess?.group || '—'}</dd>
        </dl>
      </div>
    </section>
  )
}
