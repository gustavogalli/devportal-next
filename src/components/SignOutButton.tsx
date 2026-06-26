'use client'

import { signOut } from 'next-auth/react'

// Phase 5 — SignOutButton.
// Client Component necessário porque signOut() é imperativo.
// Redireciona para / após logout (NextAuth limpa cookie JWT).

export default function SignOutButton() {
  return (
    <button
      type="button"
      className="button ghost"
      onClick={() => signOut({ callbackUrl: '/' })}
    >
      Sair
    </button>
  )
}
