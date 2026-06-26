import { RateLimiter, rateLimiter } from '../rateLimit'

// Flood/rate-limit de login — proteção contra brute-force de credenciais.
//
// Aplicado no caminho real de autenticação (provider de credenciais), que tem
// acesso ao Request (logo, ao IP) e ao resultado de cada tentativa. Conta
// FALHAS, não tentativas: cada falha de login incrementa dois buckets — um por
// IP de origem e um por conta-alvo. Um login bem-sucedido limpa o bucket da
// conta (a vítima de um ataque que finalmente acerta a senha não fica travada).
//
// Limites separados por escopo: IP alto (um NAT corporativo compartilha o IP de
// muitos usuários legítimos) e conta baixo (poucas falhas reais por conta). As
// janelas são deslizantes (ver RateLimiter).

// Janelas CURTAS por desenho. Antes a janela de conta era 6h: como o gate de
// flood roda ANTES de validar a senha (não gastar hash sob ataque), uma conta
// travada via 5 erros de digitação ficava 6h recusando a SENHA CERTA como
// "inválida", sem sinal de rate-limit e sem chance de o sucesso limpar o bucket
// (o gate corta antes do clear-on-success). Encurtar a janela mantém a defesa
// anti-brute-force (5 tentativas/15min ≈ 20/h contra uma conta) e deixa o
// usuário legítimo se recuperar em minutos. O escopo por IP é generoso porque
// um NAT corporativo compartilha um IP entre muitos usuários — só serve para
// frear spray automatizado de muitas contas a partir do mesmo IP.
export const LOGIN_IP_LIMIT = 100
export const LOGIN_IP_WINDOW_MS = 10 * 60 * 1000 // 10min
export const LOGIN_ACCOUNT_LIMIT = 5
export const LOGIN_ACCOUNT_WINDOW_MS = 15 * 60 * 1000 // 15min

const EVENT_LOGIN_IP = 'login_ip'
const EVENT_LOGIN_ACCOUNT = 'login_user'

type FloodOptions = {
  /** Limiter alternativo (testes). Default: singleton process-wide. */
  limiter?: RateLimiter
  /** Relógio injetável (testes). */
  now?: number
}

function resolveLimiter(opts?: FloodOptions): RateLimiter {
  return opts?.limiter ?? rateLimiter
}

/**
 * Chave de conta para o bucket de flood: identificador normalizado (trim +
 * lowercase). Variações de caixa do mesmo email/usuário compartilham o bucket,
 * impedindo que alternar maiúsculas escape do limite por conta.
 */
export function loginAccountKey(identifier: string): string {
  return identifier.trim().toLowerCase()
}

export type LoginFloodVerdict = {
  blocked: boolean
  scope: 'ip' | 'account' | null
}

/**
 * Verifica (sem registrar) se uma nova tentativa de login deste IP/conta já
 * excedeu algum limite. O IP é avaliado primeiro: protege contra um único
 * atacante varrendo várias contas, e não depende de resolver a conta-alvo.
 */
export function isLoginFloodBlocked(
  ip: string,
  identifier: string,
  opts?: FloodOptions,
): LoginFloodVerdict {
  const limiter = resolveLimiter(opts)
  const now = opts?.now

  if (!limiter.isAllowed(EVENT_LOGIN_IP, LOGIN_IP_LIMIT, LOGIN_IP_WINDOW_MS, ip, now)) {
    return { blocked: true, scope: 'ip' }
  }

  const accountKey = loginAccountKey(identifier)
  if (
    accountKey !== '' &&
    !limiter.isAllowed(
      EVENT_LOGIN_ACCOUNT,
      LOGIN_ACCOUNT_LIMIT,
      LOGIN_ACCOUNT_WINDOW_MS,
      accountKey,
      now,
    )
  ) {
    return { blocked: true, scope: 'account' }
  }

  return { blocked: false, scope: null }
}

/** Registra uma FALHA de login nos buckets de IP e de conta. */
export function registerLoginFailure(
  ip: string,
  identifier: string,
  opts?: FloodOptions,
): void {
  const limiter = resolveLimiter(opts)
  const now = opts?.now
  limiter.register(EVENT_LOGIN_IP, LOGIN_IP_WINDOW_MS, ip, now)
  const accountKey = loginAccountKey(identifier)
  if (accountKey !== '') {
    limiter.register(EVENT_LOGIN_ACCOUNT, LOGIN_ACCOUNT_WINDOW_MS, accountKey, now)
  }
}

/**
 * Limpa o bucket de falhas da conta após um login bem-sucedido. O bucket de IP
 * NÃO é limpo: um sucesso legítimo não deve zerar o contador de um IP que pode
 * estar atacando várias contas em paralelo.
 */
export function clearLoginAccountFlood(identifier: string, opts?: FloodOptions): void {
  const limiter = resolveLimiter(opts)
  const accountKey = loginAccountKey(identifier)
  if (accountKey !== '') {
    limiter.clear(EVENT_LOGIN_ACCOUNT, accountKey)
  }
}
