import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Phase 5 — HomeGate testes.
// Mockamos auth() de @/auth (já mockado globalmente em vitest.setup.ts,
// mas vi.hoisted garante que o mock esteja disponível antes do import).

const { authMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
}))

vi.mock('@/auth', () => ({
  auth: authMock,
  signIn: vi.fn(),
  signOut: vi.fn(),
  handlers: { GET: vi.fn(), POST: vi.fn() },
}))

import { HomeGate } from './HomeGate'

function makeSession(firstName: string | null = 'Alice', email = 'alice@dasa.com.br') {
  return {
    user: {
      id: 'uid-1',
      email,
      firstName,
      lastName: null,
      roles: ['authenticated'],
      status: 'active',
      emailVerified: true,
    },
    expires: '2027-01-01T00:00:00.000Z',
  }
}

describe('HomeGate', () => {
  beforeEach(() => authMock.mockReset())

  it('retorna null quando não autenticado (container vazio)', async () => {
    authMock.mockResolvedValueOnce(null)
    const { container } = render(await HomeGate())
    expect(container).toBeEmptyDOMElement()
  })

  it('mostra "bem-vindo de volta" quando autenticado', async () => {
    authMock.mockResolvedValueOnce(makeSession('Bob'))
    render(await HomeGate())
    expect(screen.getByText(/bem-vindo de volta/i)).toBeInTheDocument()
  })

  it('exibe o firstName do usuário', async () => {
    authMock.mockResolvedValueOnce(makeSession('Bob'))
    render(await HomeGate())
    expect(screen.getByText('Bob')).toBeInTheDocument()
  })

  it('usa email como fallback quando firstName é null', async () => {
    authMock.mockResolvedValueOnce(makeSession(null, 'maria@dasa.com.br'))
    render(await HomeGate())
    // email aparece no <strong> dentro da saudação
    expect(screen.getByText('maria@dasa.com.br')).toBeInTheDocument()
  })

  it('mostra link para /dashboard quando autenticado', async () => {
    authMock.mockResolvedValueOnce(makeSession())
    render(await HomeGate())
    expect(
      screen.getByRole('link', { name: /ir para o painel/i }),
    ).toHaveAttribute('href', '/dashboard')
  })

  it('mostra link para /apis quando autenticado', async () => {
    authMock.mockResolvedValueOnce(makeSession())
    render(await HomeGate())
    expect(
      screen.getByRole('link', { name: /ver catálogo de apis/i }),
    ).toHaveAttribute('href', '/apis')
  })
})
