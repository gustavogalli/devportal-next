// Phase 5 Wave 11.1.1 — Token store abstraction (email verify + password reset).
//
// Owner cravou 2026-06-16: fluxo de aprovação Drupal original portado para
// Node + emails. Tokens com TTL para confirmação de email + reset de senha.
//
// Schema do token:
// - 32 bytes crypto.randomBytes → base64url ~43 chars = raw token (URL-safe)
// - SHA-256 do raw → hex 64 chars = stored em DB (defense vs DB leak)
// - TTL 1h email_verify, 1h password_reset (ambos OWASP recomendado)
// - Atomic markUsed para replay defense (WHERE used_at IS NULL)

export type TokenPurpose = 'email_verify' | 'password_reset'

export type TokenInsert = {
  userId: string
  purpose: TokenPurpose
  /** SHA-256 hex do raw token. NUNCA armazene o raw. */
  tokenHash: string
  expiresAt: Date
}

export type TokenInsertResult = {
  /** Token ID interno (audit log). Diferente do raw token. */
  tokenId: string
}

export type TokenLookup = {
  purpose: TokenPurpose
  tokenHash: string
  /** Server time — passado como dependência para tests determinísticos. */
  now: Date
}

export type TokenLookupResult = {
  tokenId: string
  userId: string
} | null

export type TokenRecordSnapshot = {
  tokenId: string
  userId: string
  expiresAt: Date
  usedAt: Date | null
}

export interface TokenStore {
  /** Insere novo token. Retorna tokenId interno. */
  insert(input: TokenInsert): Promise<TokenInsertResult>

  /**
   * Procura token VÁLIDO (não-expirado, não-usado). Lookup via hash exato.
   * Retorna null se não encontrar, expirou, ou já foi usado.
   */
  findValid(input: TokenLookup): Promise<TokenLookupResult>

  /**
   * Procura token pelo hash + purpose, retornando metadata incluindo
   * usedAt e expiresAt — independente de estar válido. Usado pelo service
   * para discriminar INVALID_TOKEN vs EXPIRED vs ALREADY_USED.
   */
  findByHash(
    input: Omit<TokenLookup, 'now'>,
  ): Promise<TokenRecordSnapshot | null>

  /**
   * Marca token como usado ATOMICAMENTE — defesa contra replay attack.
   * Retorna true se este caller foi o primeiro consumer.
   * Retorna false se outro processo já consumiu (race condition perdida).
   */
  markUsed(tokenId: string, usedAt: Date): Promise<boolean>

  /** Cleanup de tokens expirados. Executado por cron diário em prod. */
  deleteExpired(now: Date): Promise<number>
}

export class TokenServiceError extends Error {
  override readonly name = 'TokenServiceError'
  constructor(
    message: string,
    public readonly code:
      | 'INVALID_TOKEN'
      | 'EXPIRED'
      | 'ALREADY_USED'
      | 'STORE_FAILURE',
    override readonly cause?: unknown,
  ) {
    super(message)
  }
}
