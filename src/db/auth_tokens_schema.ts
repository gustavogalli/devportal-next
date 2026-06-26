import {
  datetime,
  index,
  mysqlEnum,
  mysqlTable,
  serial,
  varchar,
} from 'drizzle-orm/mysql-core'

// Phase 5 Wave 11.1.1 — Tabela `auth_tokens` (NOVA, não-Drupal).
//
// Owner cravou 2026-06-16: fluxo de aprovação Drupal + emails. Tokens com TTL
// para email verify + password reset. NÃO é tabela Drupal — gerenciada pelo BFF
// Node via Drizzle + migration SQL própria (deploy/migrations/0001_auth_tokens.sql).
//
// Por que tabela separada e não usar key_value Drupal? — performance (lookup
// por hash sem JSON parsing); type-safety via Drizzle; cleanup explícito por
// expires_at; constraint replay via UNIQUE(token_hash).

export const authTokens = mysqlTable(
  'auth_tokens',
  {
    id: serial('id').primaryKey(), // bigint auto_increment
    // FK lógica para users.uuid (o id canônico do User no BFF; o register e o
    // confirmService usam o uuid). Antes era int (uid) — incompatível com o uuid.
    userId: varchar('user_id', { length: 128 }).notNull(),
    purpose: mysqlEnum('purpose', ['email_verify', 'password_reset']).notNull(),
    /**
     * SHA-256 hex (64 chars) do raw token. Indexado para lookup O(1).
     * UNIQUE para defesa contra collision (improvável mas defensivo).
     */
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    expiresAt: datetime('expires_at').notNull(),
    usedAt: datetime('used_at'), // null = não usado; Date = usado
    createdAt: datetime('created_at').notNull(),
  },
  (table) => [
    // Para consume: WHERE purpose=? AND token_hash=?
    index('idx_purpose_hash').on(table.purpose, table.tokenHash),
    // Para cleanup cron: WHERE expires_at < NOW()
    index('idx_expires').on(table.expiresAt),
    // Para audit: listar tokens de um user
    index('idx_user').on(table.userId),
  ],
)

export type AuthToken = typeof authTokens.$inferSelect
export type NewAuthToken = typeof authTokens.$inferInsert
