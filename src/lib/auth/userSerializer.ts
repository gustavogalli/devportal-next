import type { User } from '../userStoreTypes'

// Phase 5 Wave 11.1.1 — F3/SEC-04/LOGIC-11 review fix.
//
// Centraliza a serialização de User para responses HTTP admin. Allowlist
// explícito de campos — passwordHash, emailVerified raw Date, ou qualquer
// campo futuro sensível (totpSecret, internalNotes, etc.) NUNCA vaza.
//
// Type-safe: o retorno PublicAdminUser é uma forma explícita; se o type
// User mudar, o picker continua excluindo campos não-listados aqui.

export type PublicAdminUser = {
  id: string
  email: string
  firstName: string | null
  lastName: string | null
  roles: string[]
  status: 'pending' | 'active' | 'blocked'
  emailVerified: string | null
  createdAt: string
  updatedAt: string
}

export function serializeUserForAdmin(user: User): PublicAdminUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roles: user.roles,
    status: user.status,
    emailVerified: user.emailVerified ? user.emailVerified.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  }
}
