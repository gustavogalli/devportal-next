import { z } from 'zod'

// Lazy env parsing — chamado em runtime no servidor. NÃO valida no import
// para permitir `next build` rodar sem `.env.local` populado. Em HML,
// AUTH_SECRET / APIGEE_ORG / etc. são REQUERIDOS — falha cedo via `getEnv()`
// no startup do server.

const optionalString = z.string().min(1).optional()
const requiredInProd = <T extends z.ZodTypeAny>(schema: T, isProduction: boolean) =>
  isProduction ? schema : (schema.optional() as z.ZodOptional<T>)

const boolFromString = z.preprocess(
  (raw) => {
    if (raw === undefined || raw === null || raw === '') return undefined
    if (typeof raw === 'boolean') return raw
    const v = String(raw).toLowerCase().trim()
    return v === 'true' || v === '1' || v === 'yes' || v === 'on'
  },
  z.boolean(),
)

// SEC-V2-08 fix (review 2026-06-16): AUTH_SECRET aceita rotation list
// (comma-separated) — NextAuth v5 suporta para zero-downtime rotation.
// Cada secret deve ter ≥32 chars individualmente; lista pode ter 1..N.
const authSecretSchema = z.string().refine(
  (val) => {
    const secrets = val.split(',').map((s) => s.trim()).filter((s) => s.length > 0)
    if (secrets.length === 0) return false
    return secrets.every((s) => s.length >= 32)
  },
  {
    message:
      'AUTH_SECRET deve ter ≥32 chars (ou lista comma-separated de secrets ≥32 chars cada para rotation)',
  },
)

function buildEnvSchema() {
  const isProduction = process.env.NODE_ENV === 'production'

  return z.object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

    // NextAuth.js v5 — required in production
    AUTH_SECRET: requiredInProd(authSecretSchema, isProduction),
    AUTH_TRUST_HOST: boolFromString.default(true),
    NEXTAUTH_URL: z.string().url().optional(),

    // Apigee Management API — server-side only.
    // APIGEE_ORG é o nome da org Apigee (a instância que hospeda os environments
    // dev/hml/prd) — configurável, NÃO presumido. O isolamento HML vem do
    // APIGEE_ENV, que segue travado em `hml` (salvaguarda HML-only).
    GOOGLE_APPLICATION_CREDENTIALS: optionalString,
    APIGEE_ORG: requiredInProd(z.string().min(1), isProduction),
    APIGEE_ENV: requiredInProd(z.literal('hml'), isProduction),
    APIGEE_API_BASE: z.string().url().default('https://apigee.googleapis.com/v1'),

    // SMTP (Phase 5) — optional everywhere
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    SMTP_FROM: z.string().email().optional(),
    // Phase 5 (Wave 11) prep — SMTP TLS toggle
    SMTP_TLS: boolFromString.default(true),

    // --- Phase 5 — Own users DB (Wave 11, Q-FE-AUTH-01 V2) ---
    // Postgres em VM HML (mesma VM do Next BFF). Drizzle ORM.
    // Required em prod a partir da Wave 11; opcional até lá.
    DATABASE_URL: optionalString,

    // --- Phase 5 — argon2id password hashing tuning ---
    // Defaults OWASP 2026 (Password Storage Cheat Sheet):
    //   memory_cost=19 (≈512MiB), time_cost=2, parallelism=1
    // Aumentar memory_cost se servidor tiver RAM folgada (mais seguro).
    ARGON2_MEMORY_COST: z.coerce.number().int().positive().default(19),
    ARGON2_TIME_COST: z.coerce.number().int().positive().default(2),
    ARGON2_PARALLELISM: z.coerce.number().int().positive().default(1),

    // Dev / observability
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

    // Phase 5 Wave 11.1.1 SubTask 4 — Admin notification emails.
    // Lista comma-separated de emails de admins que recebem notificação quando
    // um user verifica email e entra na fila de aprovação. Opcional — se vazio,
    // não há notificação automática (admin precisa olhar /admin/users manualmente).
    ADMIN_NOTIFY_EMAILS: optionalString,

    // --- Fase 6 — cron de discovery (systemd timer) ---
    // Token compartilhado para a rota interna /api/internal/discovery-cron, que
    // o systemd timer chama via loopback (sem sessão admin). Opcional — vazio
    // desabilita o endpoint (503). Exige ≥32 chars de entropia. NUNCA commitar.
    DISCOVERY_CRON_TOKEN: z.string().min(32, 'DISCOVERY_CRON_TOKEN exige >=32 caracteres.').optional(),

    // --- Bloco 1 — cron de publicação agendada de conteúdo ---
    // Token compartilhado para /api/internal/content-cron, que promove conteúdo
    // agendado (scheduled) cuja data já passou. Mesmo modelo do cron de discovery.
    // Opcional — vazio desabilita o endpoint (503). Exige ≥32 chars. NUNCA commitar.
    CONTENT_CRON_TOKEN: z.string().min(32, 'CONTENT_CRON_TOKEN exige >=32 caracteres.').optional(),
  })
}

export type Env = z.infer<ReturnType<typeof buildEnvSchema>>

let cached: Env | undefined

/**
 * Lazy access to validated env. Throws once with a flattened error list if
 * any required variable is missing or malformed. Call only from server code
 * (route handlers, server components, middleware) — never from client.
 */
export function getEnv(): Env {
  if (cached) return cached
  const envSchema = buildEnvSchema()
  const parsed = envSchema.safeParse(process.env)
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors
    throw new Error(
      `[env] invalid configuration: ${JSON.stringify(fieldErrors, null, 2)}`,
    )
  }
  cached = parsed.data
  return cached
}

/** Test-only — clear the cache so a different process.env can be parsed. */
export function __resetEnvForTests(): void {
  cached = undefined
}
