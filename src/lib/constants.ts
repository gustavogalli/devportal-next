// Constants centralizadas — extraídas do code review 2026-06-16 (10 agentes).
// Antes: magic numbers espalhados em 3+ arquivos. Aqui é a fonte única.

/** HTTP status codes (semânticos, evita números mágicos em route handlers). */
export const HTTP = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNPROCESSABLE_ENTITY: 422,
  UPGRADE_REQUIRED: 426,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
} as const

export type HttpStatus = (typeof HTTP)[keyof typeof HTTP]

/** Limites de tamanho de input (alinhados com Zod schemas + DB columns). */
export const INPUT_LIMITS = {
  EMAIL_MAX: 255,
  PASSWORD_MIN: 12,
  PASSWORD_MAX: 256,
  NAME_MAX: 100,
  USERNAME_MIN: 3,
  USERNAME_MAX: 100,
  RAZAO_SOCIAL_MAX: 200,
  CNPJ_MIN: 14,
  CNPJ_MAX: 18,
} as const

/** Limites de protocolo HTTP (body, headers). */
export const HTTP_LIMITS = {
  /** Body cap geral em /api/portal/* — 10 KiB. */
  MAX_BODY_BYTES: 10 * 1024,
  /** Body cap sandbox (specs OpenAPI maiores) — 64 KiB. */
  MAX_SANDBOX_BODY_BYTES: 64 * 1024,
  /** Response preview cap (sandbox) — 64 KiB. */
  MAX_RESPONSE_PREVIEW_BYTES: 64 * 1024,
  /** Drupal response cap — 5 MiB (SEC-V2-02 defensive). */
  MAX_DRUPAL_RESPONSE_BYTES: 5 * 1024 * 1024,
  /** Spec OpenAPI máximo — 4 MiB. */
  MAX_SPEC_BYTES: 4 * 1024 * 1024,
} as const

/** Timeouts e retries para upstream (Drupal + Apigee). */
export const UPSTREAM = {
  DEFAULT_TIMEOUT_MS: 10_000,
  SANDBOX_TIMEOUT_MS: 15_000,
  DEFAULT_RETRIES: 2,
  BACKOFF_MULTIPLIER: 2,
  BACKOFF_BASE_MS: 100,
  BACKOFF_CAP_MS: 5_000,
} as const

/** LRU cache configs (apigee + drupal services). */
export const CACHE = {
  LRU_SIZE: 256,
  DRUPAL_TTL_MS: 60_000,
  APIGEE_PRODUCTS_TTL_MS: 60_000,
  APIGEE_DEVELOPERS_TTL_MS: 5 * 60_000,
} as const

/** Listing pagination — Apigee + Drupal devolvem batches grandes mas BFF lista N. */
export const LISTING = {
  APIGEE_PRODUCTS_COUNT: 200,
  DRUPAL_NODES_LIMIT: 200,
} as const

/** YAML/JSON parser defenses (SVC-V2-07 billion-laughs). */
export const PARSER = {
  MAX_YAML_ALIASES: 128,
  /** Cap de iterações em arrays JSON:API.included pra defesa DoS. */
  MAX_INCLUDED_ITERATIONS: 1000,
} as const
