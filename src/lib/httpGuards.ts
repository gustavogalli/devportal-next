import { NextResponse } from 'next/server'
import { jsonHeaders } from './responseHeaders'

// Wave 7.1.1 review E.1 — body size cap para defesa contra DoS via body inflation.
// 10KB é largo o suficiente pra qualquer JSON de app legítimo
// (createApp body típico tem ~200 bytes).

export const MAX_BODY_BYTES = 10 * 1024 // 10 KiB
/**
 * Cap para bodies que carregam especificação OpenAPI (admin catalog). Acompanha
 * o limite de spec do store (4 MiB) com folga para os demais campos do payload.
 */
export const MAX_SPEC_BODY_BYTES = 4 * 1024 * 1024 + 64 * 1024
/**
 * Cap para bodies de conteúdo editorial (admin content). O body Markdown do store
 * é limitado a 200_000 chars; 512 KiB cobre 200k chars pt-BR (acentos = 2 bytes)
 * + os demais campos, sem rejeitar conteúdo legítimo (a validação fina é no store).
 */
export const MAX_CONTENT_BODY_BYTES = 512 * 1024

/**
 * Retorna 413 se Content-Length exceder o cap. Null caso OK ou header ausente
 * (browsers nem sempre mandam — sniffing manual seria custoso).
 *
 * RT-V2-10 fix (review 2026-06-16): aceita `requestId` opcional para embutir
 * em response headers (correlação Cloud Logging). Quando ausente, gera UUID
 * de fallback (defense-in-depth). `maxBytes` permite caps maiores em rotas que
 * recebem spec (default = cap genérico).
 */
export function checkBodySize(
  request: Request,
  requestId?: string,
  maxBytes: number = MAX_BODY_BYTES,
): NextResponse | null {
  const raw = request.headers.get('content-length')
  if (!raw) return null
  const bytes = Number(raw)
  // Malformado (NaN, Infinity) — let JSON parser handle.
  if (!Number.isFinite(bytes)) return null
  // SEC-01 fix (review 2026-06-16): negativos OU acima do cap → 413.
  // Antes: `bytes <= MAX_BODY_BYTES` aceitava `-1` silenciosamente (CWE-191
  // integer underflow). Atacante poderia spoofar Content-Length pra burlar cap.
  if (bytes >= 0 && bytes <= maxBytes) return null
  const rid = requestId ?? crypto.randomUUID()
  return NextResponse.json(
    { message: 'Body muito grande.', maxBytes },
    { status: 413, headers: jsonHeaders(rid) },
  )
}
