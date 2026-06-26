import { getClientIp } from '../clientIp'
import type { RateLimiter } from '../rateLimit'
import {
  UserServiceError,
  validateCredentials,
  type AuthenticatedUser,
  type LoginInput,
} from '../userService'
import type { UserStore } from '../userStoreTypes'
import {
  clearLoginAccountFlood,
  isLoginFloodBlocked,
  registerLoginFailure,
} from './loginFlood'

// Orquestração do login para o provider de credenciais. O provider em si só
// devolve `User | null`; toda a lógica de proteção (flood por IP + conta, com
// limpeza no sucesso) vive aqui, onde é testável e tem o Request original em
// mãos (logo, o IP de origem).
//
// Sequência:
//   1. extrai identifier (aceita o alias `email`) + senha do payload;
//   2. se o IP ou a conta já excederam o limite de falhas → nega SEM gastar o
//      hash (economiza CPU sob ataque e não abre novo oráculo de enumeração:
//      quem floodou já forneceu o identificador);
//   3. valida as credenciais; falha → registra a falha e nega; sucesso → limpa
//      o bucket da conta e devolve o usuário.

type RawCredentials = Partial<Record<'identifier' | 'email' | 'password', unknown>> | undefined

export type CredentialsAuthorizeDeps = {
  /** Validador de credenciais (default: `validateCredentials` do userService). */
  validate?: (input: LoginInput, options: { store: UserStore }) => Promise<AuthenticatedUser>
  store: UserStore
  /** Limiter alternativo (testes). Default: singleton process-wide. */
  limiter?: RateLimiter
}

export async function credentialsAuthorize(
  rawCredentials: RawCredentials,
  request: Request | undefined,
  deps: CredentialsAuthorizeDeps,
): Promise<AuthenticatedUser | null> {
  const validate = deps.validate ?? validateCredentials
  const floodOpts = deps.limiter ? { limiter: deps.limiter } : undefined

  const identifier = String(rawCredentials?.identifier ?? rawCredentials?.email ?? '')
  const password = String(rawCredentials?.password ?? '')
  const ip = request ? getClientIp(request) : 'unknown'

  // Gate de flood ANTES de qualquer verificação de senha.
  if (isLoginFloodBlocked(ip, identifier, floodOpts).blocked) {
    return null
  }

  try {
    const user = await validate({ identifier, password }, { store: deps.store })
    // Login bem-sucedido: a conta deixa de estar "quente".
    clearLoginAccountFlood(identifier, floodOpts)
    return user
  } catch (err) {
    // Só uma falha genuína de CREDENCIAIS (senha errada ou conta inexistente)
    // conta para o flood. Conta bloqueada/não-ativada, hash legado, payload
    // malformado (ZodError) ou falha transitória de infraestrutura (ex.: banco
    // indisponível) NÃO incrementam o contador — senão uma instabilidade de DB
    // ou requisições malformadas bloqueariam contas legítimas sem nenhuma
    // tentativa real de senha. O provider de credenciais não surfaça o motivo
    // (sempre `null`).
    if (err instanceof UserServiceError && err.code === 'INVALID_CREDENTIALS') {
      registerLoginFailure(ip, identifier, floodOpts)
    }
    return null
  }
}
