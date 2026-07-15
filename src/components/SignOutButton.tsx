'use client'

import { signOut } from 'next-auth/react'
import { routePaths } from '@/lib/routePaths'
import { LogoutIcon } from '@/components/icons'

// Logout — Client Component (signOut() é imperativo).
// Redireciona para /signin após o logout (NextAuth limpa o cookie JWT).
// Renderizado no rodapé da Sidebar interna ("Sair").

export default function SignOutButton() {
  return (
    <button
      type="button"
      className="internal-logout"
      onClick={() => signOut({ callbackUrl: routePaths.signIn })}
    >
      <LogoutIcon size={18} />
      <span>Sair</span>
    </button>
  )
}
