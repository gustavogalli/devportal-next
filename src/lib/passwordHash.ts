import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2'
import bcrypt from 'bcryptjs'
import { getEnv } from './env'

// @node-rs/argon2 v2: Argon2id é o `Algorithm` default (omitido pra evitar
// problema com `const enum` sob TS isolatedModules do Next.js).

// Phase 5 Wave 11 V3 — verificação de password compatível com Drupal +
// argon2id para users novos criados pelo BFF.
//
// Q-FE-AUTH-01 V3 decision: BFF reutiliza Drupal users_field_data; precisa
// verificar passwords existentes (formato Drupal) E aceitar novos hashes
// argon2id quando user trocar senha pelo BFF.
//
// Formatos suportados (detect via prefix):
// - `$argon2id$...` → argon2 (PADRÃO para users criados/atualizados pelo BFF)
// - `$2y$...` → bcrypt (Drupal 10 padrão)
// - `$2a$...` ou `$2b$...` → bcrypt variantes (raros em Drupal mas valid)
// - `$S$...` → phpass (Drupal 7/9 legacy) — NÃO IMPLEMENTADO ainda; throws.
//
// Migration path: quando user faz login com hash legacy $2y/$S, re-hashamos
// para argon2id e salvamos no DB (lazy migration). Drupal continua aceitando
// argon2 a partir de Drupal 10.3 (password_hash_algorithm=PASSWORD_ARGON2ID).

export type HashAlgorithm = 'argon2id' | 'bcrypt' | 'phpass'

/**
 * Wave 13 (2026-06-16) — Erro específico para hash legacy phpass `$S$` do
 * Drupal 7/9. Sinaliza ao caller que user precisa fazer password-reset
 * antes de conseguir login. UI mostra prompt amigável.
 */
export class LegacyHashError extends Error {
  override readonly name = 'LegacyHashError'
  readonly code = 'LEGACY_HASH_RESET_REQUIRED' as const
}

export function detectHashAlgorithm(hash: string): HashAlgorithm | null {
  if (!hash) return null
  if (hash.startsWith('$argon2id$') || hash.startsWith('$argon2i$') || hash.startsWith('$argon2d$')) {
    return 'argon2id'
  }
  if (hash.startsWith('$2y$') || hash.startsWith('$2a$') || hash.startsWith('$2b$')) {
    return 'bcrypt'
  }
  if (hash.startsWith('$S$')) {
    return 'phpass'
  }
  return null
}

// @node-rs/argon2 (napi-rs) substitui o `argon2` nativo. Prebuilds cobrem
// Node 26+ sem precisar rebuild from source na VM HML.
function argonOpts() {
  const env = getEnv()
  return {
    // algorithm omitido — default já é Argon2id.
    memoryCost: 2 ** env.ARGON2_MEMORY_COST,
    timeCost: env.ARGON2_TIME_COST,
    parallelism: env.ARGON2_PARALLELISM,
  }
}

/**
 * Hash a password com argon2id (formato padrão para novos users / mudança senha).
 */
export async function hashPassword(plain: string): Promise<string> {
  return argonHash(plain, argonOpts())
}

/**
 * Verifica password contra hash. Detecta algoritmo automaticamente.
 * Retorna { valid, needsRehash } — needsRehash=true quando hash é legacy
 * (bcrypt/phpass) → caller deve re-hash com argon2id após verify success.
 */
export async function verifyPassword(
  hash: string,
  plain: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (!hash || !plain) return { valid: false, needsRehash: false }

  const algo = detectHashAlgorithm(hash)
  switch (algo) {
    case 'argon2id':
      try {
        // @node-rs/argon2 verify() lê os parâmetros do próprio hash string
        // (memoryCost, timeCost, parallelism estão embutidos no `$argon2id$v=19$m=...,t=...,p=...$`).
        const valid = await argonVerify(hash, plain)
        return { valid, needsRehash: false }
      } catch {
        return { valid: false, needsRehash: false }
      }

    case 'bcrypt': {
      // Drupal 10 default. bcryptjs aceita $2y$ format diretamente.
      try {
        const valid = await bcrypt.compare(plain, hash)
        // Legacy format → flag for re-hash to argon2id.
        return { valid, needsRehash: valid }
      } catch {
        return { valid: false, needsRehash: false }
      }
    }

    case 'phpass':
      // Drupal 7/9 legacy phpass SHA-512. Wave 13 decision (2026-06-16):
      // Option (a) — force password-reset no 1º login para users legacy.
      // Vantagens: zero risk de mis-implementation phpass; UX clara; força user
      // a setar senha argon2id (forward-compatible).
      // Caller detecta este throw e dispara fluxo "defina nova senha" (UI).
      throw new LegacyHashError(
        'Sua conta usa formato de senha antigo (Drupal legacy). Por favor, defina uma nova senha clicando em "Esqueci minha senha".',
      )

    default:
      // Hash desconhecido (mal-formed) → não valida.
      return { valid: false, needsRehash: false }
  }
}
