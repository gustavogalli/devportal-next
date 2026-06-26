import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UsersContent } from './page'
import { bffJson } from '@/lib/bffClient'
import type { AdminUserRow, AdminUsersResponse } from '@/lib/adminService'

// Admin — Pessoas (/admin/users). Inventário com ações de moderação por linha.
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
// A coluna "Ações" renderiza <AdminUserActions>, um client component que usa
// useRouter — precisa do mock de next/navigation no ambiente de teste.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
const mockBffJson = vi.mocked(bffJson)

function row(o: Partial<AdminUserRow> = {}): AdminUserRow {
  return {
    uid: 1,
    id: 'u-1',
    username: 'alice',
    email: 'alice@dasa.com.br',
    displayName: 'Alice Silva',
    firstName: 'Alice',
    lastName: 'Silva',
    roles: ['authenticated'],
    status: 'active',
    emailVerified: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...o,
  }
}

function makeResp(o: Partial<AdminUsersResponse> = {}): AdminUsersResponse {
  const users = o.users ?? [row()]
  return {
    users,
    total: users.length,
    note: `${users.length} desenvolvedor(es) no inventário.`,
    ...o,
  }
}

describe('Admin users (/admin/users) content', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('chama o BFF do inventário de pessoas', async () => {
    mockBffJson.mockResolvedValue(makeResp())
    render(await UsersContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/users')
  })

  it('BFF falha → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('boom'))
    render(await UsersContent())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('inventário vazio → empty-state', async () => {
    mockBffJson.mockResolvedValue(makeResp({ users: [] }))
    render(await UsersContent())
    expect(screen.getByText(/nenhum desenvolvedor/i)).toBeInTheDocument()
  })

  it('lista os developers com nome, e-mail e status', async () => {
    mockBffJson.mockResolvedValue(
      makeResp({
        users: [
          row({ id: 'u-1', displayName: 'Alice Silva', email: 'alice@dasa.com.br', status: 'active' }),
          row({ id: 'u-2', displayName: 'bob', email: 'bob@dasa.com.br', status: 'blocked', emailVerified: false, uid: null }),
        ],
      }),
    )
    render(await UsersContent())
    expect(screen.getByText('Alice Silva')).toBeInTheDocument()
    expect(screen.getByText('bob@dasa.com.br')).toBeInTheDocument()
    expect(screen.getByText('bloqueado')).toBeInTheDocument()
    // uid ausente é renderizado como travessão.
    expect(screen.getByText('—')).toBeInTheDocument()
    // Coluna "Ações": o botão certo por status (active→Bloquear, blocked→Desbloquear).
    expect(screen.getByRole('button', { name: 'Bloquear' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desbloquear' })).toBeInTheDocument()
  })

  it('linha pending mostra o botão Aprovar', async () => {
    mockBffJson.mockResolvedValue(makeResp({ users: [row({ status: 'pending' })] }))
    render(await UsersContent())
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeInTheDocument()
  })
})
