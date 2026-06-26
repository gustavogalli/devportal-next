import 'server-only'
import { cache } from 'react'
import { headers as nextHeaders } from 'next/headers'
import { getCurrentUser, isAdmin, type CurrentUser } from './auth'

// Phase 3 Wave 12 batch 7 foundation — server-side session helper para
// Server Components (não pode receber Request direto, usa next/headers).
//
// Wave 11.1 (Phase 5 NextAuth) vai substituir esta implementação por
// `auth()` do NextAuth — interface CurrentUser estável, callers não mudam.

export type ServerSession =
  | { authenticated: true; user: CurrentUser; isAdmin: boolean }
  | { authenticated: false; user: null; isAdmin: false }

/**
 * Lê sessão atual em Server Components / Route Handlers via next/headers.
 *
 * Implementação Phase 3 = reconstrói Request a partir dos headers e usa
 * `getCurrentUser` existente (dev/test mode). Wave 11.1 vai substituir
 * pelo `auth()` do NextAuth com Credentials provider lendo cookie real.
 */
// Envolto em React.cache: páginas admin chamam getServerSession() no
// admin/layout.tsx E dentro de <RequireAccess> de cada página filha. Sem o
// cache, são duas resoluções de sessão (em produção: 2 queries ao Cloud SQL)
// por pageview. React.cache deduplica para uma única execução dentro do mesmo
// render RSC. Fora de um render (testes) é passthrough — sem estado entre calls.
export const getServerSession = cache(async (): Promise<ServerSession> => {
  const headers = await nextHeaders()
  // Reconstrói Request-like com headers do server context.
  const request = new Request('http://internal/server-session', { headers })
  const user = await getCurrentUser(request)
  if (!user) {
    return { authenticated: false, user: null, isAdmin: false }
  }
  return { authenticated: true, user, isAdmin: isAdmin(user) }
})
