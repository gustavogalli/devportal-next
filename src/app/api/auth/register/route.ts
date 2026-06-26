import { NextResponse } from 'next/server'
import { z } from 'zod'
import { registerNewUser } from '@/lib/auth/registerService'
import { usersStore } from '@/lib/usersStore'
import { getTokenStore } from '@/lib/tokens'
import { getMailer } from '@/lib/mailer'
import { getEnv } from '@/lib/env'
import { jsonHeaders } from '@/lib/responseHeaders'
import { checkBodySize } from '@/lib/httpGuards'
import { decodePayload } from '@/lib/auth/payloadDecode'
import { UserServiceError } from '@/lib/userService'

// Phase 5 Wave 11.1 — POST /api/auth/register
// Orquestra via registerService (createUser + issueToken + email) — a rota
// só valida o body e traduz erros para HTTP. CRITICAL-02 (Wave 13): schema
// re-define preprocess de email explicitamente; não usa .extend() sobre base.

const emailField = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v),
  z.string().email().max(255),
)

const confirmSchema = z
  .object({
    email: emailField,
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    password: z
      .string()
      .min(12, 'A senha precisa ter ao menos 12 caracteres.')
      .max(256),
    confirmPassword: z.string(),
  })
  .strict()
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Senhas não conferem.',
    path: ['confirmPassword'],
  })

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

  const sizeError = checkBodySize(request, requestId)
  if (sizeError) return sizeError

  // Decodificação tolerante (form ou JSON). Corpo ausente/inválido vira `{}`,
  // reprovado em seguida pelo schema (400 com os erros de campo).
  const rawBody = await decodePayload(request)

  const parsed = confirmSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { message: 'Dados inválidos.', errors: parsed.error.flatten().fieldErrors },
      { status: 400, headers: jsonHeaders(requestId) },
    )
  }

  // Remove confirmPassword antes de passar ao service.
  const { confirmPassword: _cp, ...input } = parsed.data

  try {
    const env = getEnv()
    const baseUrl = env.NEXTAUTH_URL ?? 'http://localhost:3000'
    const result = await registerNewUser(
      input,
      {
        userStore: usersStore,
        tokenStore: getTokenStore(),
        mailer: getMailer(),
        baseUrl,
      },
      requestId,
    )
    return NextResponse.json(
      { userId: result.user.id, email: result.user.email, mailQueued: result.mailQueued },
      { status: 201, headers: jsonHeaders(requestId) },
    )
  } catch (err) {
    if (err instanceof UserServiceError && err.code === 'EMAIL_TAKEN') {
      return NextResponse.json(
        { message: 'Email já cadastrado.' },
        { status: 409, headers: jsonHeaders(requestId) },
      )
    }
    console.error(
      '[api/auth/register]',
      err instanceof Error ? err.message : String(err),
      { requestId },
    )
    return NextResponse.json(
      { message: 'Erro interno.' },
      { status: 500, headers: jsonHeaders(requestId) },
    )
  }
}
