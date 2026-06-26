import type { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { buildSessionPayload } from '@/lib/auth/sessionPayload'
import { authJsonResponse } from '@/lib/auth/portalResponse'

// GET /api/react-auth/session — endpoint público de sessão do portal.
// Sempre responde 200: sem sessão → {authenticated:false, user:null};
// com sessão → {authenticated:true, user:{...}}. Cache não-armazenável e
// cookie XSRF (double-submit) emitidos pelo builder de resposta de auth.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const user = await getCurrentUser(request)
  const payload = await buildSessionPayload(user)
  return authJsonResponse(payload, { status: 200, requestId, request })
}
