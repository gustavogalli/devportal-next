import { and, eq, lt, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { authTokens } from '@/db/auth_tokens_schema'
import type {
  TokenInsert,
  TokenInsertResult,
  TokenLookup,
  TokenLookupResult,
  TokenRecordSnapshot,
  TokenStore,
} from './types'

// Phase 5 Wave 11.1.1 — MysqlTokenStore (Drizzle).
//
// Backed por tabela auth_tokens (deploy/migrations/0001_auth_tokens.sql +
// 0006 que troca user_id para VARCHAR). userId aqui é o uuid do User (id
// canônico do BFF), igual ao que register/confirmService usam — NÃO o uid
// numérico. markUsed usa UPDATE atomic com WHERE used_at IS NULL (replay defense).

export type MysqlTokenStoreDb = MySql2Database<Record<string, unknown>>

export class MysqlTokenStore implements TokenStore {
  constructor(private readonly db: MysqlTokenStoreDb) {}

  async insert(input: TokenInsert): Promise<TokenInsertResult> {
    if (!input.userId) {
      throw new Error('MysqlTokenStore.insert: userId is required')
    }
    const now = new Date()
    const result = await this.db.insert(authTokens).values({
      userId: input.userId,
      purpose: input.purpose,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      createdAt: now,
    })
    // mysql2 retorna ResultSetHeader com insertId em array [header, fields]
    const insertId = (result as unknown as Array<{ insertId: number }>)[0]?.insertId
    if (!insertId) {
      throw new Error('MysqlTokenStore.insert: insertId missing in result')
    }
    return { tokenId: String(insertId) }
  }

  async findValid(input: TokenLookup): Promise<TokenLookupResult> {
    const rows = await this.db
      .select({
        id: authTokens.id,
        userId: authTokens.userId,
        usedAt: authTokens.usedAt,
        expiresAt: authTokens.expiresAt,
      })
      .from(authTokens)
      .where(
        and(
          eq(authTokens.purpose, input.purpose),
          eq(authTokens.tokenHash, input.tokenHash),
        ),
      )
      .limit(1)

    const row = rows[0]
    if (!row) return null
    if (row.usedAt !== null) return null
    if (row.expiresAt.getTime() <= input.now.getTime()) return null
    return { tokenId: String(row.id), userId: String(row.userId) }
  }

  async findByHash(
    input: Omit<TokenLookup, 'now'>,
  ): Promise<TokenRecordSnapshot | null> {
    const rows = await this.db
      .select({
        id: authTokens.id,
        userId: authTokens.userId,
        usedAt: authTokens.usedAt,
        expiresAt: authTokens.expiresAt,
      })
      .from(authTokens)
      .where(
        and(
          eq(authTokens.purpose, input.purpose),
          eq(authTokens.tokenHash, input.tokenHash),
        ),
      )
      .limit(1)

    const row = rows[0]
    if (!row) return null
    return {
      tokenId: String(row.id),
      userId: String(row.userId),
      expiresAt: row.expiresAt,
      usedAt: row.usedAt,
    }
  }

  async markUsed(tokenId: string, usedAt: Date): Promise<boolean> {
    const idNum = parseInt(tokenId, 10)
    if (!Number.isFinite(idNum)) return false
    // Atomic update — só se ainda não foi usado (WHERE used_at IS NULL).
    // Sob race: o primeiro UPDATE muda affectedRows=1, segundo affectedRows=0.
    const result = await this.db
      .update(authTokens)
      .set({ usedAt })
      .where(and(eq(authTokens.id, idNum), sql`${authTokens.usedAt} IS NULL`))

    const affected = (result as unknown as Array<{ affectedRows: number }>)[0]
      ?.affectedRows
    return affected === 1
  }

  async deleteExpired(now: Date): Promise<number> {
    const result = await this.db
      .delete(authTokens)
      .where(lt(authTokens.expiresAt, now))
    const affected = (result as unknown as Array<{ affectedRows: number }>)[0]
      ?.affectedRows
    return affected ?? 0
  }
}
