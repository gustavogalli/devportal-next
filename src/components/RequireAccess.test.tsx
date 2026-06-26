import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RequireAccess } from './RequireAccess'
import { getServerSession } from '@/lib/serverSession'
import type { CurrentUser } from '@/lib/auth'

// Phase 3 Wave 12 batch 4 — RequireAccess (reconstruído; sumiu com src/components/).
// Server Component wrapper que gateia conteúdo por sessão (e role admin).
vi.mock('@/lib/serverSession', () => ({ getServerSession: vi.fn() }))
const mockSession = vi.mocked(getServerSession)

function makeUser(roles: string[] = ['authenticated']): CurrentUser {
  return { id: 'u-1', email: 'u@dasa.com.br', roles }
}

const protectedChild = <p>conteúdo protegido</p>

describe('RequireAccess', () => {
  beforeEach(() => {
    mockSession.mockReset()
  })

  it('não autenticado → empty-state com CTA login, sem renderizar o filho', async () => {
    mockSession.mockResolvedValue({ authenticated: false, user: null, isAdmin: false })
    render(await RequireAccess({ children: protectedChild }))
    expect(screen.getByRole('link', { name: /entrar/i })).toHaveAttribute(
      'href',
      '/signin',
    )
    expect(screen.queryByText('conteúdo protegido')).not.toBeInTheDocument()
  })

  it('autenticado (não-admin) sem adminOnly → renderiza o filho', async () => {
    mockSession.mockResolvedValue({ authenticated: true, user: makeUser(), isAdmin: false })
    render(await RequireAccess({ children: protectedChild }))
    expect(screen.getByText('conteúdo protegido')).toBeInTheDocument()
  })

  it('adminOnly + não-admin → permissão insuficiente, sem renderizar o filho', async () => {
    mockSession.mockResolvedValue({ authenticated: true, user: makeUser(), isAdmin: false })
    render(await RequireAccess({ children: protectedChild, adminOnly: true }))
    expect(screen.getByText(/permiss[ãa]o insuficiente/i)).toBeInTheDocument()
    expect(screen.queryByText('conteúdo protegido')).not.toBeInTheDocument()
  })

  it('adminOnly + admin → renderiza o filho', async () => {
    mockSession.mockResolvedValue({
      authenticated: true,
      user: makeUser(['authenticated', 'administrator']),
      isAdmin: true,
    })
    render(await RequireAccess({ children: protectedChild, adminOnly: true }))
    expect(screen.getByText('conteúdo protegido')).toBeInTheDocument()
  })
})
