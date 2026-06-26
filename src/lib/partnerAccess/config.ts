import { z } from 'zod'

// Port do `defaultPartnerAccessConfig()` + `normalizePartnerAccessConfig()` do
// `PartnerAccessPolicyTrait.php` (linhas 14-110).
//
// Fonte da config:
// - PHP lê de `\Drupal::state()->get('dasa_portal_fixes.partner_access')`.
// - Node lê do env var `PARTNER_ACCESS_CONFIG` (JSON string). Phase 4 vai
//   substituir pela leitura via Drupal headless JSON:API enquanto Drupal
//   continuar sendo source-of-truth da matriz.
// - Vazio/ausente: usa defaults (deny mode com 2 exemplos disabled).

// SVC-08 fix (review 2026-06-16): strings vazias em apiProducts/apiSlugs
// passavam silenciosamente — depois `allowedSet.has("")` sempre falsa, mas
// gerava noise em logs. `.min(1)` força rejeição na validação do save.
const partnerRuleSchema = z.object({
  label: z.string().default(''),
  group: z.string().default(''),
  approverEmail: z.string().default(''),
  apiProducts: z.array(z.string().min(1)).default([]),
  apiSlugs: z.array(z.string().min(1)).default([]),
  enabled: z.boolean().default(true),
  notes: z.string().default(''),
})

export type PartnerRule = z.infer<typeof partnerRuleSchema>

const partnerAccessConfigSchema = z.object({
  approval: z
    .object({
      enabled: z.boolean().default(true),
      emailNotificationsReady: z.boolean().default(false),
      defaultApproverLabel: z.string().default('Grupo Portal DASA'),
    })
    .default({
      enabled: true,
      emailNotificationsReady: false,
      defaultApproverLabel: 'Grupo Portal DASA',
    }),
  access: z
    .object({
      enabled: z.boolean().default(true),
      fallbackMode: z.enum(['deny', 'public']).default('deny'),
    })
    .default({ enabled: true, fallbackMode: 'deny' }),
  domains: z.record(z.string(), partnerRuleSchema).default({}),
  roles: z.record(z.string(), partnerRuleSchema).default({}),
  examples: z.record(z.string(), partnerRuleSchema).default({}),
})

export type PartnerAccessConfig = z.infer<typeof partnerAccessConfigSchema>

// Reproduzido do PHP linhas 14-46 — `defaultPartnerAccessConfig()`.
export function defaultPartnerAccessConfig(): PartnerAccessConfig {
  return partnerAccessConfigSchema.parse({
    approval: {
      enabled: true,
      emailNotificationsReady: false,
      defaultApproverLabel: 'Grupo Portal DASA',
    },
    access: { enabled: true, fallbackMode: 'deny' },
    domains: {},
    roles: {},
    examples: {
      'fulano.com.br': {
        label: 'Parceiro Fulano',
        group: 'grupo-fulano',
        approverEmail: 'aprovador.portal@dasa.com.br',
        apiProducts: ['resultados-product'],
        apiSlugs: ['vinc-fhir-delivery'],
        enabled: false,
        notes:
          'Exemplo: copiar para domains e trocar pelos dados contratuais reais.',
      },
      'fulano3.com.br': {
        label: 'Parceiro Fulano 3',
        group: 'grupo-fulano-3',
        approverEmail: 'aprovador.portal@dasa.com.br',
        apiProducts: ['token-service-product'],
        apiSlugs: ['token-service'],
        enabled: false,
        notes:
          'Exemplo: este dominio enxergaria somente as APIs mapeadas aqui.',
      },
    },
  })
}

// Wave 10 — schema exposto p/ admin save endpoint validar payload.
export { partnerAccessConfigSchema }

let cached: PartnerAccessConfig | undefined
let runtimeOverride: PartnerAccessConfig | undefined

/**
 * Carrega a config do env `PARTNER_ACCESS_CONFIG` (JSON string). Vazio/inválido
 * → defaults. Cache lazy — `__resetPartnerAccessConfigForTests()` limpa.
 */
export function loadPartnerAccessConfig(): PartnerAccessConfig {
  // Wave 10: runtimeOverride tem prioridade (admin save persiste em memória).
  if (runtimeOverride) return runtimeOverride
  if (cached) return cached

  const raw = process.env.PARTNER_ACCESS_CONFIG?.trim()
  if (!raw) {
    cached = defaultPartnerAccessConfig()
    return cached
  }

  try {
    const parsed = JSON.parse(raw) as unknown
    cached = partnerAccessConfigSchema.parse(parsed)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(
      '[partnerAccess] PARTNER_ACCESS_CONFIG malformado, caindo no default:',
      message,
    )
    cached = defaultPartnerAccessConfig()
  }
  return cached
}

/**
 * Wave 10 — atualiza config em memória (admin save).
 * **NÃO É DURÁVEL** — restart de processo perde mudanças. Phase 6 vai migrar
 * pra storage durável (Drupal state via custom endpoint OU DB próprio).
 * Vide Q-ADMIN-04 em open-questions.
 *
 * Validação Zod garante shape correto antes de persistir; chamadores
 * posteriores a `loadPartnerAccessConfig` lerão o novo valor imediatamente.
 *
 * W10 review HIGH-01 — race condition: Node single-thread garante atomicidade
 * de assignment, mas duas requests POST concorrentes podem "last write wins".
 * Aceitável enquanto durability='in_memory_only' (Q-ADMIN-04 trackeia migração
 * pra storage durável + transaction em Phase 6).
 */
export function savePartnerAccessConfig(input: unknown): PartnerAccessConfig {
  const validated = partnerAccessConfigSchema.parse(input)
  runtimeOverride = validated
  return validated
}

export function __resetPartnerAccessConfigForTests(): void {
  cached = undefined
  runtimeOverride = undefined
}

// --- Fase 6 — persistência durável (Cloud SQL) ---

/**
 * Hidrata o override em memória a partir do store durável (Cloud SQL). Best-
 * effort — chamado no GET admin para refletir a config persistida mesmo após
 * restart do processo. Retorna a config carregada ou null (cai no env/default).
 */
export async function hydratePartnerAccessFromStore(): Promise<PartnerAccessConfig | null> {
  const { getPartnerAccessStore } = await import('./store')
  const stored = await getPartnerAccessStore().load()
  if (!stored) return null
  const validated = partnerAccessConfigSchema.parse(stored)
  runtimeOverride = validated
  return validated
}

/**
 * Salva a matriz de forma DURÁVEL (Cloud SQL quando DATABASE_URL presente; senão
 * in-memory). Valida o shape, persiste no store e atualiza o override em memória
 * para que `loadPartnerAccessConfig` (síncrono) reflita imediatamente no processo.
 */
export async function savePartnerAccessConfigDurable(
  input: unknown,
  actorId: string,
): Promise<PartnerAccessConfig> {
  const validated = partnerAccessConfigSchema.parse(input)
  const { getPartnerAccessStore } = await import('./store')
  await getPartnerAccessStore().save(validated, actorId)
  runtimeOverride = validated
  return validated
}
