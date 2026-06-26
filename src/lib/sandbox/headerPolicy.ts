// Política de headers do sandbox/try-it.
//
// Modelo **allowlist** (não denylist): só passam adiante headers cujo nome
// normalizado (lowercase+trim) está em `SANDBOX_BASE_ALLOWED_HEADERS` OU foi
// derivado da operação (parâmetros `in: header` + securitySchemes `apiKey` em
// header). Além disso, qualquer header em `SANDBOX_FORBIDDEN_HEADERS` é cortado
// mesmo que apareça na allowlist (defesa em profundidade contra hop-by-hop /
// spoofing de proxy).
//
// `authorization` e `apikey`/`api-key` são permitidos de propósito: o try-it
// existe para o desenvolvedor chamar a API com a credencial dele. O destino já
// está limitado a hosts públicos da allowlist (Apigee/DASA) com IP público e o
// valor de `authorization` é o que o caller coloca no body, não a sessão do
// portal. `cookie`/`set-cookie` permanecem proibidos.

import { extractSecuritySchemes } from '../spec/extract'
import type { OpenApiDocument } from '../spec/types'

/** Headers base sempre candidatos a passar adiante. */
export const SANDBOX_BASE_ALLOWED_HEADERS: readonly string[] = [
  'accept',
  'authorization',
  'content-type',
  'apikey',
  'api-key',
  'x-correlation-id',
  'x-request-id',
  'x-traceid',
  'traceparent',
  'tracestate',
]

/** Headers nunca repassados — hop-by-hop, spoofing de proxy e credenciais de browser. */
export const SANDBOX_FORBIDDEN_HEADERS: ReadonlySet<string> = new Set([
  'connection',
  'content-length',
  'cookie',
  'forwarded',
  'host',
  'proxy-authorization',
  'set-cookie',
  'te',
  'transfer-encoding',
  'upgrade',
  'via',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
])

/**
 * Nomes de header permitidos derivados da operação: parâmetros declarados como
 * `in: header` + securitySchemes do tipo `apiKey` posicionados em header. Devolve
 * nomes em lowercase, sem duplicatas.
 */
export function operationAllowedHeaderNames(
  operation: Record<string, unknown>,
  spec: OpenApiDocument,
): string[] {
  const names = new Set<string>()

  const parameters = operation.parameters
  if (Array.isArray(parameters)) {
    for (const parameter of parameters) {
      if (parameter === null || typeof parameter !== 'object') continue
      const p = parameter as Record<string, unknown>
      if (p.in === 'header' && typeof p.name === 'string' && p.name.trim() !== '') {
        names.add(p.name.trim().toLowerCase())
      }
    }
  }

  for (const scheme of extractSecuritySchemes(spec, operation)) {
    if (
      scheme.type === 'apiKey' &&
      (scheme.in === 'header' || scheme.in === '') &&
      scheme.headerName !== ''
    ) {
      names.add(scheme.headerName.trim().toLowerCase())
    }
  }

  return [...names]
}

/**
 * Filtra os headers fornecidos pelo caller mantendo somente os permitidos
 * (allowlist base + derivados da operação) e nunca os proibidos. Preserva a
 * grafia original do nome no resultado (a comparação é case-insensitive).
 */
export function filterSandboxHeaders(
  headers: Record<string, string>,
  operation: Record<string, unknown>,
  spec: OpenApiDocument,
): Record<string, string> {
  const allowed = new Set<string>([
    ...SANDBOX_BASE_ALLOWED_HEADERS,
    ...operationAllowedHeaderNames(operation, spec),
  ])

  const filtered: Record<string, string> = {}
  for (const [name, value] of Object.entries(headers)) {
    const normalized = name.trim().toLowerCase()
    if (SANDBOX_FORBIDDEN_HEADERS.has(normalized) || !allowed.has(normalized)) continue
    filtered[name] = value
  }
  return filtered
}
