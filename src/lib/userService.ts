import { z } from 'zod'
import { normalizeUsername } from './auth/usernameNormalize'
import {
  hashPassword as hashPasswordHelper,
  verifyPassword as verifyPasswordHelper,
  LegacyHashError,
} from './passwordHash'
import { UserStoreError, type UserStore } from './userStoreTypes'

// Phase 5 Wave 11 — userService — fluxo Drupal-style em Node.
// Q-FE-AUTH-01 V2: NextAuth Credentials provider chama validateCredentials();
// /api/auth/register chama createUser(); /api/auth/password-reset chama
// requestPasswordReset() e consumePasswordResetToken().
//
// Defesas:
// - argon2id hash (OWASP 2026 recommendation)
// - Zod input validation antes de qualquer interação com store
// - Email lowercase comparison (case-insensitive em lookup, case-preserving em store)
// - Constant-time verify via argon2.verify (built-in)
// - User-friendly errors em PT-BR; technical errors em English/cause

// Email coercion — trim + lowercase ANTES da validação format (caso contrário
// `  Alice@Example.com  ` falharia .email() validation).
const emailField = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v),
  z.string().email().max(255),
)

export const registerInputSchema = z.object({
  email: emailField,
  password: z
    .string()
    .min(12, 'A senha precisa ter ao menos 12 caracteres.')
    .max(256, 'Senha excede o limite.'),
  firstName: z.string().min(1).max(100).optional(),
  lastName: z.string().min(1).max(100).optional(),
})

export type RegisterInput = z.infer<typeof registerInputSchema>

// O login aceita email OU nome de usuário no campo `identifier`. Só trimamos
// (sem forçar lowercase): a normalização case-insensitive acontece no lookup
// (findByEmail/findByUsername usam LOWER()), preservando o valor original.
const identifierField = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim() : v),
  z.string().min(1).max(255),
)

export const loginInputSchema = z.object({
  identifier: identifierField,
  password: z.string().min(1).max(256),
})

export type LoginInput = z.infer<typeof loginInputSchema>

export type AuthenticatedUser = {
  id: string
  email: string
  firstName: string | null
  lastName: string | null
  roles: string[]
  status: 'pending' | 'active' | 'blocked'
  emailVerified: boolean
}

export class UserServiceError extends Error {
  override readonly name = 'UserServiceError'
  constructor(
    message: string,
    public readonly code:
      | 'EMAIL_TAKEN'
      | 'INVALID_CREDENTIALS'
      | 'EMAIL_NOT_VERIFIED'
      | 'PENDING_ADMIN_APPROVAL'
      | 'BLOCKED'
      | 'NOT_FOUND'
      | 'LEGACY_HASH_RESET_REQUIRED',
    public readonly statusCode: number,
  ) {
    super(message)
  }
}

// Re-export helpers from passwordHash module (V3 — supports Drupal bcrypt + argon2).
export { hashPasswordHelper as hashPassword }

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  const result = await verifyPasswordHelper(hash, plain).catch(() => null)
  return result?.valid === true
}

/**
 * Wave 13 (2026-06-16) — verify password com tratamento explícito de hash legacy.
 * Diferente de `verifyPassword`, este preserva LegacyHashError em vez de
 * silenciar. Usado em `validateCredentials` para retornar UserServiceError
 * com código LEGACY_HASH_RESET_REQUIRED.
 */
async function verifyPasswordOrThrow(hash: string, plain: string): Promise<boolean> {
  const result = await verifyPasswordHelper(hash, plain)
  return result.valid
}

// PHASE5-01 (review adversarial) — defesa de timing oracle.
// Quando o email não existe, ainda precisamos gastar o MESMO trabalho
// memory-hard de um login real, senão o tempo de resposta revela se o email
// está cadastrado. O dummy hash anterior era um literal fixo
// (`m=65536,t=2,p=1`), divergindo do `argonOpts()` configurado via env — o
// verify dummy ficava mais lento/rápido que o real (diff ~42ms detectável).
// Aqui geramos o dummy via `hashPassword` (mesmos params dos users reais),
// lazy + memoizado por processo (env é estático após boot).
let dummyVerificationHashPromise: Promise<string> | null = null
function getDummyVerificationHash(): Promise<string> {
  if (dummyVerificationHashPromise === null) {
    dummyVerificationHashPromise = hashPasswordHelper(
      'timing-defense-placeholder-never-a-real-password',
    )
  }
  return dummyVerificationHashPromise
}

import type { User as DbUser, NewUser as DbNewUser } from './userStoreTypes'

function toAuthenticatedUser(u: DbUser): AuthenticatedUser {
  return {
    id: u.id,
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    roles: u.roles,
    status: u.status as 'pending' | 'active' | 'blocked',
    emailVerified: u.emailVerified !== null,
  }
}

/**
 * Registration — port do Drupal user_register em Node.
 *
 * Fluxo Drupal "admin approval required" (confirmado pelo owner 2026-06-16):
 * 1. createUser cria user com status='pending', emailVerified=null
 * 2. Caller (route handler) gera token verify + envia email
 * 3. User clica link → verify-email route → markEmailVerified
 *    (status continua 'pending', emailVerified=Date)
 * 4. Admin lista pending+verified, aprova → updateStatus('active') + welcome email
 *
 * Para tests/dev que precisam pular o fluxo: passar `autoActivate=true`.
 */
export async function createUser(
  input: RegisterInput,
  options: { store: UserStore; autoActivate?: boolean },
): Promise<AuthenticatedUser> {
  // Defensive: re-parse via Zod schema garantindo email lowercase + trim
  // mesmo se caller passar input bruto bypassing schema.
  const parsed = registerInputSchema.parse(input)
  const store = options.store
  const passwordHash = await hashPasswordHelper(parsed.password)
  const autoActivate = options.autoActivate ?? false
  const initialStatus: DbNewUser['status'] = autoActivate ? 'active' : 'pending'
  const newUser: DbNewUser = {
    email: parsed.email,
    // Normaliza o username antes de persistir/provisionar (hook user_presave):
    // deriva da parte local do email quando não há nome técnico válido.
    username: normalizeUsername(null, parsed.email),
    passwordHash,
    firstName: parsed.firstName ?? null,
    lastName: parsed.lastName ?? null,
    roles: ['authenticated'],
    status: initialStatus,
    emailVerified: autoActivate ? new Date() : null,
  }
  try {
    const created = await store.create(newUser)
    return toAuthenticatedUser(created)
  } catch (err) {
    if (err instanceof UserStoreError && err.code === 'EMAIL_TAKEN') {
      throw new UserServiceError(
        'Email já cadastrado.',
        'EMAIL_TAKEN',
        409,
      )
    }
    throw err
  }
}

/**
 * Resolve a conta de login a partir do identificador: tenta email primeiro e,
 * se não houver, busca por nome de usuário (ambos case-insensitive no store).
 */
export async function resolveAccountForLogin(
  identifier: string,
  store: UserStore,
): Promise<DbUser | null> {
  // Guard defensivo: identificador vazio nunca resolve conta — evita 2 queries
  // inúteis caso um caller chame sem validar antes.
  if (identifier.trim() === '') return null
  const byEmail = await store.findByEmail(identifier)
  if (byEmail) return byEmail
  return store.findByUsername(identifier)
}

/**
 * Login — valida credenciais para o provider de credenciais.
 * Retorna user autenticado OU lança UserServiceError.
 *
 * Aceita email OU nome de usuário (`identifier`). Verificação de senha em tempo
 * constante via argon2. A checagem de status (bloqueada/pendente) ocorre ANTES
 * da verificação de senha — só contas ativas chegam à verificação. Para um
 * identificador inexistente, um hash dummy é verificado mesmo assim, evitando
 * que o tempo de resposta revele se a conta existe.
 */
export async function validateCredentials(
  input: LoginInput,
  options: { store: UserStore },
): Promise<AuthenticatedUser> {
  // Defensive parse — identifier trimmed mesmo se caller passar raw.
  const parsed = loginInputSchema.parse(input)
  const store = options.store
  const user = await resolveAccountForLogin(parsed.identifier, store)
  if (!user) {
    // Timing defense (PHASE5-01) — verifica um dummy hash com os MESMOS params
    // argon2 de um user real, para que o tempo não revele se a conta existe.
    // `.catch(() => null)` garante que o caminho "conta inexistente" SEMPRE
    // termine em INVALID_CREDENTIALS — uma falha de hash não deve virar um erro
    // de tipo/status diferente (que seria, ele próprio, um oracle de existência).
    const dummyHash = await getDummyVerificationHash().catch(() => null)
    if (dummyHash) {
      await verifyPassword(dummyHash, parsed.password).catch(() => false)
    }
    throw new UserServiceError(
      'Credenciais inválidas.',
      'INVALID_CREDENTIALS',
      401,
    )
  }

  // Gate de status ANTES da senha — só contas ativas são autenticadas. Mas,
  // para o TEMPO de resposta não revelar a existência de contas blocked/pending
  // (que sem isto seriam mais rápidas por pularem o argon2), gastamos o mesmo
  // trabalho memory-hard de um login real antes de negar — igual ao caminho
  // "conta inexistente" (PHASE5-01). Sem isso, blocked/pending são distinguíveis
  // de active/inexistente só pela latência → oráculo de enumeração.
  if (user.status !== 'active') {
    const dummyHash = await getDummyVerificationHash().catch(() => null)
    if (dummyHash) {
      await verifyPassword(dummyHash, parsed.password).catch(() => false)
    }
    if (user.status === 'blocked') {
      throw new UserServiceError(
        'Conta bloqueada. Contate o administrador.',
        'BLOCKED',
        403,
      )
    }
    // pending — fluxo de aprovação:
    // - emailVerified=null → ainda não confirmou o email → EMAIL_NOT_VERIFIED
    // - emailVerified=Date → verificou mas aguarda aprovação → PENDING_ADMIN_APPROVAL
    if (user.emailVerified === null) {
      throw new UserServiceError(
        'Verifique seu email para ativar a conta.',
        'EMAIL_NOT_VERIFIED',
        403,
      )
    }
    throw new UserServiceError(
      'Sua conta foi verificada mas aguarda aprovação do administrador.',
      'PENDING_ADMIN_APPROVAL',
      403,
    )
  }

  // Wave 13 (2026-06-16): catch LegacyHashError para retornar 426 "Upgrade
  // Required" — UI exibe prompt para password-reset. User legacy com hash $S$
  // phpass cai aqui.
  let ok = false
  try {
    ok = await verifyPasswordOrThrow(user.passwordHash, parsed.password)
  } catch (err) {
    if (err instanceof LegacyHashError) {
      throw new UserServiceError(
        err.message,
        'LEGACY_HASH_RESET_REQUIRED',
        426, // Upgrade Required
      )
    }
    throw err
  }
  if (!ok) {
    throw new UserServiceError(
      'Credenciais inválidas.',
      'INVALID_CREDENTIALS',
      401,
    )
  }

  return toAuthenticatedUser(user)
}
