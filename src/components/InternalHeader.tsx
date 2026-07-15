import Link from 'next/link'
import { routePaths } from '@/lib/routePaths'
import DasaLogoMark from '@/components/DasaLogoMark'
import { BellIcon, HelpIcon } from '@/components/icons'

// Cabeçalho das telas internas (logadas) — novo design "Dasa for Developers".
// Server Component: recebe o usuário do AuthAwareShell e deriva as iniciais do
// avatar. Ajuda → /faq, avatar → /perfil. O sino é placeholder (sem painel de
// notificações ainda).

type HeaderUser = {
  firstName?: string | null
  lastName?: string | null
  email: string
}

export function initialsFrom(user: HeaderUser): string {
  const first = (user.firstName ?? '').trim()
  const last = (user.lastName ?? '').trim()
  if (first || last) {
    const a = first.charAt(0)
    const b = last.charAt(0)
    return (a + b || a || b).toUpperCase().slice(0, 2)
  }
  const email = user.email.trim()
  const local = email.split('@')[0] ?? ''
  return (local.slice(0, 2) || '?').toUpperCase()
}

export function displayNameFrom(user: HeaderUser): string {
  const name = [user.firstName, user.lastName]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(' ')
  return name || user.email
}

export default function InternalHeader({ user }: { user: HeaderUser }) {
  const initials = initialsFrom(user)
  const name = displayNameFrom(user)

  return (
    <header className="internal-header" role="banner">
      <Link
        href={routePaths.catalog}
        className="internal-brand"
        aria-label="Dasa for Developers"
      >
        <span className="internal-brand-mark" aria-hidden="true">
          <DasaLogoMark size={22} />
        </span>
        <span className="internal-brand-text">Dasa for Developers</span>
      </Link>

      <div className="internal-header-actions">
        <Link href={routePaths.faq} className="internal-icon-button" aria-label="Ajuda">
          <HelpIcon size={20} />
        </Link>
        <button type="button" className="internal-icon-button" aria-label="Notificações">
          <BellIcon size={20} />
        </button>
        <Link
          href={routePaths.profile}
          className="internal-avatar"
          aria-label={`Perfil de ${name}`}
          title={name}
        >
          {initials}
        </Link>
      </div>
    </header>
  )
}
