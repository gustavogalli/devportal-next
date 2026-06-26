import type { CurrentUser } from '../auth'
import {
  loadPartnerAccessConfig,
  resolveForUser,
  toPublicPayload,
  type PublicAccessPayload,
} from '../partnerAccess'
import { loadSelfServiceProductIds } from '../productsService'

// Payload público de sessão do portal — o mesmo contrato que o frontend lê para
// saber se há sessão e quem é o usuário. Diferente do profile, NÃO consulta o
// Apigee (sem contagem de apps): é um check de sessão barato e sempre disponível.
//
// `partnerAccess` reusa o resolver de política de parceiro (domínio/grupo →
// products/APIs liberados); admin recebe bypass.

export type SessionUser = {
  uid: number
  email: string
  username: string
  displayName: string
  firstName: string
  lastName: string
  roles: string[]
  partnerAccess: PublicAccessPayload
}

export type SessionPayload =
  | { authenticated: false; user: null }
  | { authenticated: true; user: SessionUser }

/** Deriva o username a partir do email (parte antes do `@`); cai no fallback. */
function usernameFromEmail(email: string, fallback: string): string {
  const at = email.indexOf('@')
  if (at <= 0) return fallback
  return email.slice(0, at)
}

/**
 * Monta o payload de sessão. `null` (sem sessão) → `{authenticated:false,
 * user:null}`. A resolução de products self-service é fail-soft: se o Apigee
 * estiver indisponível, a política de parceiro é calculada sobre uma lista
 * vazia em vez de derrubar o endpoint de sessão.
 */
export async function buildSessionPayload(
  user: CurrentUser | null,
): Promise<SessionPayload> {
  if (!user) {
    return { authenticated: false, user: null }
  }

  const availableProductIds = await loadSelfServiceProductIds().catch(() => [])
  const config = loadPartnerAccessConfig()
  const access = resolveForUser(user, config, availableProductIds, [])

  // Username real (coluna `name`) quando disponível; senão deriva do email.
  // displayName segue o username (paridade com o nome de exibição do portal).
  const username =
    user.username && user.username.trim() !== ''
      ? user.username
      : usernameFromEmail(user.email, user.id)

  // uid numérico interno; quando ausente (modo dev/test por header), tenta o id
  // e cai em 0 se não for numérico.
  const uid =
    typeof user.uid === 'number' && Number.isFinite(user.uid)
      ? user.uid
      : Number.isFinite(Number(user.id))
        ? Number(user.id)
        : 0

  return {
    authenticated: true,
    user: {
      uid,
      email: user.email,
      username,
      displayName: username,
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      roles: [...user.roles],
      partnerAccess: toPublicPayload(access),
    },
  }
}
