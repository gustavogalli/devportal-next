import { getEnv } from '../env'
import { getDb } from '@/db'
import { InMemoryTokenStore } from './inMemory'
import { MysqlTokenStore } from './mysql'
import type { TokenStore } from './types'

// Phase 5 Wave 11.1.1 — Token store factory + singleton.
//
// - DATABASE_URL presente → MysqlTokenStore (HML/prod, persistente)
// - DATABASE_URL ausente E NODE_ENV != production → InMemoryTokenStore (dev/test)
// - DATABASE_URL ausente E NODE_ENV = production → throw fail-loud
//
// Mesma estratégia da Mailer factory (sem silent fallback em prod).

let cached: TokenStore | undefined

export function getTokenStore(): TokenStore {
  if (cached) return cached
  const env = getEnv()

  if (env.DATABASE_URL) {
    cached = new MysqlTokenStore(
      // Drizzle types differ between schemas; cast to any aceito por Drizzle.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      getDb() as any,
    )
    return cached
  }

  if (env.NODE_ENV === 'production') {
    throw new Error(
      '[tokens] NODE_ENV=production requires DATABASE_URL configured. ' +
        'auth_tokens table must exist (deploy/migrations/0001_auth_tokens.sql).',
    )
  }

  cached = new InMemoryTokenStore()
  return cached
}

/** Test-only — limpa singleton. */
export function resetTokenStoreForTests(): void {
  cached = undefined
}

// Re-exports para API ergonômica.
export { hashToken, issueToken, consumeToken, peekToken, isExpiredToken } from './service'
export {
  type TokenPurpose,
  type TokenStore,
  type TokenInsert,
  type TokenLookup,
  TokenServiceError,
} from './types'
export { InMemoryTokenStore } from './inMemory'
