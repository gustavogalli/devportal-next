import { createHash, randomBytes } from 'node:crypto'
import {
  type TokenPurpose,
  type TokenStore,
  TokenServiceError,
} from './types'

// Phase 5 Wave 11.1.1 — Token issue/consume service.
//
// Encapsula a lógica entre store cru e route handlers. Garante:
// - Raw token URL-safe (base64url 32 bytes = ~43 chars)
// - Hash SHA-256 persistido em vez do raw (defense vs DB leak)
// - TTL configurável por purpose (1h default, OWASP)
// - Replay defense via TokenStore.markUsed atomic
// - Errors tipados (TokenServiceError) que route handlers traduzem para HTTP

const RAW_TOKEN_BYTES = 32 // 32 bytes = ~43 chars base64url, entropy ≥ 256 bits

export type IssueTokenInput = {
  userId: string
  purpose: TokenPurpose
  ttlMs: number
  /** Server time — passado como dep para tests determinísticos. */
  now: Date
}

export type IssueTokenResult = {
  /**
   * Raw token URL-safe. Aparece UMA VEZ — envie no email/URL e descarte.
   * NUNCA persistir, logar, nem ecoar de volta ao cliente.
   */
  rawToken: string
  tokenId: string
  expiresAt: Date
}

export type ConsumeTokenInput = {
  rawToken: string
  purpose: TokenPurpose
  now: Date
}

export type ConsumeTokenResult = {
  userId: string
  tokenId: string
}

/** SHA-256 hex de um string. Determinístico, sem salt — para lookup. */
export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

export async function issueToken(
  input: IssueTokenInput,
  store: TokenStore,
): Promise<IssueTokenResult> {
  if (input.ttlMs <= 0) {
    throw new TokenServiceError(
      `TTL must be positive (got ${input.ttlMs})`,
      'STORE_FAILURE',
    )
  }

  const rawToken = randomBytes(RAW_TOKEN_BYTES).toString('base64url')
  const tokenHash = hashToken(rawToken)
  const expiresAt = new Date(input.now.getTime() + input.ttlMs)

  const { tokenId } = await store.insert({
    userId: input.userId,
    purpose: input.purpose,
    tokenHash,
    expiresAt,
  })

  return { rawToken, tokenId, expiresAt }
}

export async function consumeToken(
  input: ConsumeTokenInput,
  store: TokenStore,
): Promise<ConsumeTokenResult> {
  if (!input.rawToken) {
    throw new TokenServiceError('token is empty', 'INVALID_TOKEN')
  }

  const tokenHash = hashToken(input.rawToken)
  // findByHash retorna metadata raw (sem filtros) — assim discriminamos
  // INVALID_TOKEN vs EXPIRED vs ALREADY_USED em vez de devolver INVALID
  // para tudo. Mensagens user-facing podem ainda ser genéricas em rotas
  // de produção; manter o code interno discriminado ajuda audit log.
  const record = await store.findByHash({ purpose: input.purpose, tokenHash })
  if (!record) {
    throw new TokenServiceError('token is invalid', 'INVALID_TOKEN')
  }
  if (record.usedAt !== null) {
    throw new TokenServiceError('token already used', 'ALREADY_USED')
  }
  if (record.expiresAt.getTime() <= input.now.getTime()) {
    throw new TokenServiceError('token expired', 'EXPIRED')
  }

  const claimed = await store.markUsed(record.tokenId, input.now)
  if (!claimed) {
    // Race condition lost — outro processo consumiu entre findByHash e markUsed.
    throw new TokenServiceError('token already used', 'ALREADY_USED')
  }

  return { userId: record.userId, tokenId: record.tokenId }
}

/**
 * Valida um token SEM consumir (não chama markUsed). Usado quando o efeito de
 * escrita pode falhar (write-side gated/transitório) e o token só deve ser
 * gasto APÓS o sucesso — preserva a re-tentativa. Lança igual ao consumeToken
 * (INVALID_TOKEN / ALREADY_USED / EXPIRED).
 */
export async function peekToken(
  input: ConsumeTokenInput,
  store: TokenStore,
): Promise<ConsumeTokenResult> {
  if (!input.rawToken) {
    throw new TokenServiceError('token is empty', 'INVALID_TOKEN')
  }
  const tokenHash = hashToken(input.rawToken)
  const record = await store.findByHash({ purpose: input.purpose, tokenHash })
  if (!record) {
    throw new TokenServiceError('token is invalid', 'INVALID_TOKEN')
  }
  if (record.usedAt !== null) {
    throw new TokenServiceError('token already used', 'ALREADY_USED')
  }
  if (record.expiresAt.getTime() <= input.now.getTime()) {
    throw new TokenServiceError('token expired', 'EXPIRED')
  }
  return { userId: record.userId, tokenId: record.tokenId }
}

// Helper para diferenciar EXPIRED (útil quando UI pode oferecer re-issue):
// chamado DEPOIS de consumeToken throw INVALID_TOKEN, faz lookup mais permissivo
// e diz se há registro EXPIRED para esse hash.
export async function isExpiredToken(
  rawToken: string,
  purpose: TokenPurpose,
  store: TokenStore,
  now: Date,
): Promise<boolean> {
  if (!rawToken) return false
  const tokenHash = hashToken(rawToken)
  // Verificamos com "now" no passado (= sempre válido se existir):
  const inDistantPast = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000)
  const everExisted = await store.findValid({
    purpose,
    tokenHash,
    now: inDistantPast,
  })
  if (!everExisted) return false
  const stillValid = await store.findValid({ purpose, tokenHash, now })
  return !stillValid
}
