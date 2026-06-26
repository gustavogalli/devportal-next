import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2'
import mysql from 'mysql2/promise'
import { getEnv } from '@/lib/env'
import * as schema from './schema'

// Phase 5 Wave 11.1 — Drizzle MySQL connection.
// Cloud SQL HML existing instance `apigee-portal-drupal-hml` MySQL 8.0.41
// via Cloud SQL Proxy local em 127.0.0.1:3306 (configured by systemd unit).
//
// DATABASE_URL format: mysql://user[:pass]@host:port/db
// Em prod, password resolvido via Cloud SQL Auth Proxy + Workload Identity.

let pool: mysql.Pool | undefined
let db: MySql2Database<typeof schema> | undefined

/**
 * Lazy database connection — abre pool na primeira chamada.
 * Server Components/Routes chamam `getDb()` em request handlers.
 *
 * Pool config: max 10 connections, timeout 5s. Cloud SQL HML tier
 * db-custom-2-7680 suporta ~75 connections, ficamos folgados.
 */
export function getDb(): MySql2Database<typeof schema> {
  if (db) return db
  const env = getEnv()
  if (!env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL não configurado. Wave 11.1 — adicionar via /etc/devportal-next/env.',
    )
  }
  pool = mysql.createPool({
    uri: env.DATABASE_URL,
    connectionLimit: 10,
    connectTimeout: 5_000,
    // ssl: { rejectUnauthorized: true }, // Cloud SQL Proxy lida com TLS
  })
  db = drizzle(pool, { schema, mode: 'default' })
  return db
}

/** Test helper — limpa pool + db cache. */
export async function __resetDbForTests(): Promise<void> {
  if (pool) await pool.end().catch(() => {})
  pool = undefined
  db = undefined
}

export { schema }
