import { randomBytes } from 'node:crypto'
import type {
  TokenInsert,
  TokenInsertResult,
  TokenLookup,
  TokenLookupResult,
  TokenRecordSnapshot,
  TokenStore,
} from './types'

// Phase 5 Wave 11.1.1 — InMemoryTokenStore.
//
// Storage local em Map. Usado em testes e em dev/test quando DATABASE_URL
// ausente. NÃO usa em prod (tokens perdem-se no restart do server).
//
// Defesa replay: markUsed atomic — Map.get + check usedAt + set marca uma
// vez. JavaScript single-thread garante atomicidade dentro do event loop.

type TokenRecord = {
  tokenId: string
  userId: string
  purpose: string
  tokenHash: string
  expiresAt: Date
  usedAt: Date | null
}

export class InMemoryTokenStore implements TokenStore {
  private records = new Map<string, TokenRecord>()

  async insert(input: TokenInsert): Promise<TokenInsertResult> {
    const tokenId = `tok-${randomBytes(8).toString('hex')}`
    this.records.set(tokenId, {
      tokenId,
      userId: input.userId,
      purpose: input.purpose,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      usedAt: null,
    })
    return { tokenId }
  }

  async findValid(input: TokenLookup): Promise<TokenLookupResult> {
    for (const r of this.records.values()) {
      if (r.purpose !== input.purpose) continue
      if (r.tokenHash !== input.tokenHash) continue
      if (r.usedAt !== null) continue
      if (r.expiresAt.getTime() <= input.now.getTime()) continue
      return { tokenId: r.tokenId, userId: r.userId }
    }
    return null
  }

  async findByHash(
    input: Omit<TokenLookup, 'now'>,
  ): Promise<TokenRecordSnapshot | null> {
    for (const r of this.records.values()) {
      if (r.purpose !== input.purpose) continue
      if (r.tokenHash !== input.tokenHash) continue
      return {
        tokenId: r.tokenId,
        userId: r.userId,
        expiresAt: r.expiresAt,
        usedAt: r.usedAt,
      }
    }
    return null
  }

  async markUsed(tokenId: string, usedAt: Date): Promise<boolean> {
    const r = this.records.get(tokenId)
    if (!r) return false
    if (r.usedAt !== null) return false
    r.usedAt = usedAt
    return true
  }

  async deleteExpired(now: Date): Promise<number> {
    let removed = 0
    for (const [id, r] of this.records.entries()) {
      if (r.expiresAt.getTime() < now.getTime()) {
        this.records.delete(id)
        removed += 1
      }
    }
    return removed
  }

  /** Test helper — limpa todos os tokens. */
  reset(): void {
    this.records.clear()
  }
}
