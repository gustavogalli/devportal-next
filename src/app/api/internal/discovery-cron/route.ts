import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getEnv } from '@/lib/env'
import { enqueueDiscoverySyncThrottled, runDiscoveryWorker } from '@/lib/platformDiscovery/worker'
import { jsonHeaders } from '@/lib/responseHeaders'

// Endpoint interno do cron de discovery. Chamado pelo systemd timer via loopback
// com um token compartilhado (header x-cron-token). NÃO usa sessão admin — o
// cron não tem usuário. Sem DISCOVERY_CRON_TOKEN configurado → 503 (desligado).

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function tokenMatches(provided: string | null, expected: string): boolean {
  if (!provided) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const expected = getEnv().DISCOVERY_CRON_TOKEN

  if (!expected) {
    return NextResponse.json(
      { message: 'Cron de discovery desabilitado (DISCOVERY_CRON_TOKEN ausente).', requestId },
      { status: 503, headers: jsonHeaders(requestId) },
    )
  }

  if (!tokenMatches(request.headers.get('x-cron-token'), expected)) {
    return NextResponse.json(
      { message: 'Token de cron inválido.', requestId },
      { status: 401, headers: jsonHeaders(requestId) },
    )
  }

  try {
    // Throttle de enfileiramento (#13): respeita a janela mínima entre enqueues;
    // mesmo throttled, ainda drena a fila (tarefas pendentes de runs anteriores).
    const outcome = await enqueueDiscoverySyncThrottled('cron')
    const result = await runDiscoveryWorker()
    return NextResponse.json(
      {
        enqueued: outcome.enqueued ? outcome.task.id : null,
        throttled: !outcome.enqueued,
        processed: result.processed,
        results: result.results.map((r) => ({ id: r.id, ok: r.ok })),
        requestId,
      },
      { status: 200, headers: jsonHeaders(requestId) },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/internal/discovery-cron]', message, { requestId })
    return NextResponse.json(
      { message: 'Cron de discovery falhou.', requestId },
      { status: 500, headers: jsonHeaders(requestId) },
    )
  }
}
