import { hashPassword } from '../passwordHash'
import { getTokenStore, peekToken, TokenServiceError, type TokenStore } from '../tokens'
import { usersStore } from '../usersStore'
import { UserStoreError } from '../userStoreTypes'
import type { UserStore } from '../userStoreTypes'

// Confirmação dos fluxos de e-mail: verificação de conta (email_verify) e
// redefinição de senha (password_reset). Consome o token de uso único e aplica
// o efeito no user store. Token inválido/expirado/usado e usuário inexistente
// viram mensagem genérica (anti-enumeração). Erro inesperado (DB/infra) →
// UNAVAILABLE (a rota traduz para 503) e o token NÃO é consumido (re-tentável).

export type ConfirmDeps = {
  tokenStore?: TokenStore
  userStore?: UserStore
  now?: () => Date
  hash?: (password: string) => Promise<string>
}

export type ConfirmResult =
  | { ok: true }
  | { ok: false; code: 'INVALID' | 'UNAVAILABLE'; message: string }

function mapConfirmError(err: unknown): ConfirmResult {
  // Erro esperado de domínio (token inválido/expirado/usado ou usuário
  // inexistente) → link inválido, mensagem genérica (anti-enumeração).
  if (err instanceof TokenServiceError || err instanceof UserStoreError) {
    return { ok: false, code: 'INVALID', message: 'Link inválido ou expirado.' }
  }
  // Erro inesperado (DB/infra) → UNAVAILABLE: a rota traduz para 503 e o token
  // NÃO foi consumido (re-tentativa funciona quando o serviço se recupera).
  return { ok: false, code: 'UNAVAILABLE', message: 'Operação temporariamente indisponível.' }
}

export async function confirmEmailVerification(rawToken: string, deps: ConfirmDeps = {}): Promise<ConfirmResult> {
  const tokenStore = deps.tokenStore ?? getTokenStore()
  const userStore = deps.userStore ?? usersStore
  const now = deps.now ?? (() => new Date())
  try {
    // Valida sem consumir → escreve → consome só no sucesso. Se o write falhar
    // (gated 503 ou transitório), o token NÃO é gasto e a re-tentativa funciona.
    const at = now()
    const { userId, tokenId } = await peekToken({ rawToken, purpose: 'email_verify', now: at }, tokenStore)
    await userStore.markEmailVerified(userId)
    await tokenStore.markUsed(tokenId, at)
    return { ok: true }
  } catch (err) {
    return mapConfirmError(err)
  }
}

export async function confirmPasswordReset(
  rawToken: string,
  password: string,
  deps: ConfirmDeps = {},
): Promise<ConfirmResult> {
  const tokenStore = deps.tokenStore ?? getTokenStore()
  const userStore = deps.userStore ?? usersStore
  const now = deps.now ?? (() => new Date())
  const hash = deps.hash ?? hashPassword
  try {
    // Valida sem consumir → escreve → consome só no sucesso (preserva re-tentativa).
    const at = now()
    const { userId, tokenId } = await peekToken({ rawToken, purpose: 'password_reset', now: at }, tokenStore)
    const passwordHash = await hash(password)
    await userStore.updatePassword(userId, passwordHash)
    await tokenStore.markUsed(tokenId, at)
    return { ok: true }
  } catch (err) {
    return mapConfirmError(err)
  }
}
