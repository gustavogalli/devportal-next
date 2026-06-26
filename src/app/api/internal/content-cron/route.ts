import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getEnv } from '@/lib/env'
import { jsonHeaders } from '@/lib/responseHeaders'
import { publishDueScheduledContent } from '@/lib/content/store'

// Bloco 1 (workflow/moderação) — cron interno de publicação agendada. Promove
// conteúdo com status 'scheduled' cuja data já passou para 'published'. Chamado
// pelo systemd timer via loopback com token compartilhado (x-cron-token); sem
// sessão admin. Sem CONTENT_CRON_TOKEN configurado → 503 (desligado).
//
// A visibilidade pública de agendados-vencidos já é lazy (o store mostra como
// público mesmo antes da promoção); este cron apenas materializa a transição
// para refletir o status real (idempotente).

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
  const expected = getEnv().CONTENT_CRON_TOKEN

  if (!expected) {
    return NextResponse.json(
      { message: 'Cron de conteúdo desabilitado (CONTENT_CRON_TOKEN ausente).', requestId },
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
    const promoted = await publishDueScheduledContent()
    return NextResponse.json(
      {
        promoted: promoted.length,
        ids: promoted.map((p) => p.id),
        requestId,
      },
      { status: 200, headers: jsonHeaders(requestId) },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/internal/content-cron]', message, { requestId })
    return NextResponse.json(
      { message: 'Cron de conteúdo falhou.', requestId },
      { status: 500, headers: jsonHeaders(requestId) },
    )
  }
}
