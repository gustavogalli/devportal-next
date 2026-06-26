// Auth helper — Phase 5 wired com NextAuth v5.
//
// Em prod: lê sessão JWT via `auth()` do NextAuth (cookie `__Secure-authjs.session-token`).
// Em dev/test: aceita headers `X-Dev-User-Id`, `X-Dev-User-Email`, `X-Dev-User-Roles`
// para simular sessão em testes contract (sem precisar login flow real).
//
// Convenção: route handlers chamam `await getCurrentUser(request)` e
// retornam 401 quando `null`.

import { auth } from '@/auth'
import { usersStore } from './usersStore'

export type CurrentUser = {
  id: string
  email: string
  /** Roles do user (`administrator` libera bypass em partnerAccess). */
  roles: string[]
  // Perfil opcional — preenchido quando a sessão é resolvida contra o store
  // (caminho de produção). No modo dev/test por header ficam ausentes; o shape
  // de sessão cai nos fallbacks (username derivado do email, uid 0).
  /** uid numérico interno (exposto no shape público de sessão). */
  uid?: number
  /** Nome de usuário real (coluna `name`). */
  username?: string
  firstName?: string | null
  lastName?: string | null
}

const DEV_USER_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/
const DEV_EMAIL_PATTERN = /^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
const DEV_ROLE_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/

function isDevOrTestMode(): boolean {
  const env = (process.env.NODE_ENV ?? '').trim().toLowerCase()
  return env === 'development' || env === 'test'
}

function parseRolesHeader(header: string | null): string[] {
  if (!header) return []
  // Dedup via Set (review H-2): header `'admin,admin'` virava `['admin', 'admin']`.
  // Phase 5+ NextAuth pode expor `user.roles` à UI; duplicatas no array poluem.
  return Array.from(
    new Set(
      header
        .split(',')
        .map((r) => r.trim())
        .filter((r) => DEV_ROLE_PATTERN.test(r)),
    ),
  )
}

// Wave 9 — gate de admin. Paridade com PHP `rejectNonAdmin()` que checa
// `in_array('administrator', $roles, TRUE)` (case-sensitive).
export function isAdmin(user: CurrentUser): boolean {
  return user.roles.includes('administrator')
}

export async function getCurrentUser(request: Request): Promise<CurrentUser | null> {
  // Dev/test mode: header-based auth permite tests sem login real.
  if (isDevOrTestMode()) {
    const id = request.headers.get('x-dev-user-id')
    if (id && DEV_USER_ID_PATTERN.test(id)) {
      const headerEmail = request.headers.get('x-dev-user-email')
      const email =
        headerEmail && DEV_EMAIL_PATTERN.test(headerEmail)
          ? headerEmail.toLowerCase()
          : `${id}@dev.local`
      const roles = parseRolesHeader(request.headers.get('x-dev-user-roles'))
      return { id, email, roles }
    }
    // Sem headers em test → fallthrough para NextAuth (que retornará null sem cookie).
  }

  // Prod: lê sessão real via NextAuth v5. `auth()` decodifica JWT do cookie.
  const session = await auth()
  if (!session?.user) return null
  const sessionUser = session.user as {
    id?: unknown
    email?: unknown
    roles?: unknown
  }
  if (typeof sessionUser.id !== 'string' || typeof sessionUser.email !== 'string') {
    return null
  }
  // PHASE5-02 + review de segurança (2026-06-26) — o JWT vive ~30 dias. Se o
  // admin bloquear OU rebaixar/revogar papéis do usuário DEPOIS do login, o
  // token continua decodificando com os dados antigos. Revalidamos o usuário no
  // store a cada request autenticado e usamos status E PAPÉIS FRESCOS dele — não
  // os do JWT (que congelaria um `administrator` já revogado). Allowlist (só
  // `active` passa). Fail-closed: erro de DB → null (preferimos negar a manter
  // sessão de um usuário possivelmente bloqueado/rebaixado). O `liveUser` já é
  // carregado aqui, então usar `liveUser.roles` tem custo de I/O zero.
  const liveUser = await usersStore.findById(sessionUser.id).catch(() => null)
  if (!liveUser || liveUser.status !== 'active') return null

  // Repassa o perfil real (uid numérico, username, nome) já carregado na
  // revalidação — o shape público de sessão usa esses campos para a paridade.
  return {
    id: sessionUser.id,
    email: sessionUser.email.toLowerCase(),
    // Papéis FRESCOS do store, não do JWT → rebaixar/revogar admin tem efeito
    // imediato em vez de só após o token expirar.
    roles: liveUser.roles.length > 0 ? liveUser.roles : ['authenticated'],
    uid: liveUser.uid,
    username: liveUser.username,
    firstName: liveUser.firstName,
    lastName: liveUser.lastName,
  }
}
