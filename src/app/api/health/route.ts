import { NextResponse } from 'next/server'

// FU-01 resolvido em Phase 1.1; refinado em Phase 1.2 e 1.3:
// - removidos process.pid/uptime/version (info disclosure CWE-200 em endpoint
//   internet-facing)
// - handler HEAD adicionado (Cloud Run startup probes podem usar HEAD)
// - Cache-Control: no-store (CDN/edge não devem cachear health → mascaria
//   downtime real)
// - HEAD inclui Content-Type matching GET (per RFC 9110 §9.3.2 "the server
//   SHOULD send the same header fields in response to a HEAD request as it
//   would have sent if the request had been a GET")
//
// Phase 2 vai criar `/api/ready` separado fazendo checks reais (Apigee,
// Drupal headless); `/api/health` permanece liveness puro.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const HEALTH_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
} as const

const OK_BODY = JSON.stringify({ status: 'ok' })

export function GET(): NextResponse {
  return new NextResponse(OK_BODY, { status: 200, headers: HEALTH_HEADERS })
}

// HEAD retorna mesmas headers que GET porém com body vazio.
export function HEAD(): NextResponse {
  return new NextResponse(null, { status: 200, headers: HEALTH_HEADERS })
}
