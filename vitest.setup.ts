import { afterEach, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { __resetPartnerAccessConfigForTests } from './src/lib/partnerAccess'

// Mock global de @/auth — jsdom não resolve next/server que next-auth importa.
// Por padrão `auth()` retorna null (tests rodam como anonymous).
// Test files que precisam de session podem fazer `vi.mocked(auth).mockResolvedValue(...)`.
vi.mock('@/auth', () => ({
  auth: vi.fn(async () => null),
  signIn: vi.fn(),
  signOut: vi.fn(),
  handlers: { GET: vi.fn(), POST: vi.fn() },
}))
vi.mock('next-auth', () => ({
  AuthError: class AuthError extends Error {
    type = 'CredentialsSignin'
  },
}))

// Phase 2 Wave 2-5.1 fix (review H-7): cache global de `loadPartnerAccessConfig`
// pode contaminar entre testes. Resetar APÓS cada test é defensivo e barato.
// Cada test file pode adicionalmente chamar manualmente em `beforeEach` se
// precisar garantir estado limpo ANTES do test.
afterEach(() => {
  __resetPartnerAccessConfigForTests()
})
