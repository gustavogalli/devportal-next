import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { getProfile } from '@/lib/profileService'
import { jsonHeaders } from '@/lib/responseHeaders'

// Phase 2 Wave 3 — port de `ReactPortalController::profile` (PHP linha 828).
// Path: GET /api/portal/profile.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  if (!user) {
    return NextResponse.json(
      { message: 'Autenticacao obrigatoria.' },
      { status: 401, headers: jsonHeaders(requestId) },
    )
  }

  try {
    const profile = await getProfile(user)
    return NextResponse.json(profile, {
      status: 200,
      headers: jsonHeaders(requestId),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[api/portal/profile]', message, { requestId, userId: user.id })
    return NextResponse.json(
      { message: 'Entre no portal para carregar seu perfil.' },
      { status: 502, headers: jsonHeaders(requestId) },
    )
  }
}
