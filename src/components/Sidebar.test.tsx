import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Phase 5 — Sidebar testes.
// Sidebar é Client Component (usa usePathname). Mockamos next/navigation.

const { usePathnameMock } = vi.hoisted(() => ({
  usePathnameMock: vi.fn(() => '/dashboard'),
}))

vi.mock('next/navigation', () => ({
  usePathname: usePathnameMock,
}))

import Sidebar from './Sidebar'

const BASE_USER = {
  firstName: 'Alice',
  email: 'alice@dasa.com.br',
}

describe('Sidebar', () => {
  beforeEach(() => {
    usePathnameMock.mockReturnValue('/dashboard')
  })

  it('renderiza o link "Painel" apontando para /dashboard', () => {
    render(<Sidebar user={BASE_USER} isAdmin={false} />)
    expect(
      screen.getByRole('link', { name: /painel/i }),
    ).toHaveAttribute('href', '/dashboard')
  })

  it('renderiza os links de navegação principais', () => {
    render(<Sidebar user={BASE_USER} isAdmin={false} />)
    expect(screen.getByRole('link', { name: /catálogo de apis/i })).toHaveAttribute('href', '/apis')
    expect(screen.getByRole('link', { name: /meus apps/i })).toHaveAttribute('href', '/apps')
    expect(screen.getByRole('link', { name: /produtos/i })).toHaveAttribute('href', '/products')
    expect(screen.getByRole('link', { name: /perfil/i })).toHaveAttribute('href', '/profile')
  })

  it('mostra seção admin quando isAdmin=true', () => {
    render(<Sidebar user={BASE_USER} isAdmin={true} />)
    expect(screen.getByRole('link', { name: /visão geral admin/i })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('link', { name: /catálogo admin/i })).toHaveAttribute('href', '/admin/catalog')
    expect(screen.getByRole('link', { name: /acesso de parceiros/i })).toHaveAttribute('href', '/admin/partner-access')
  })

  it('NÃO mostra seção admin quando isAdmin=false', () => {
    render(<Sidebar user={BASE_USER} isAdmin={false} />)
    expect(screen.queryByRole('link', { name: /visão geral admin/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /catálogo admin/i })).not.toBeInTheDocument()
  })

  it('aplica classe "active" no link da rota atual', () => {
    usePathnameMock.mockReturnValue('/apis')
    render(<Sidebar user={BASE_USER} isAdmin={false} />)
    const apisLink = screen.getByRole('link', { name: /catálogo de apis/i })
    expect(apisLink.className).toContain('active')
    const dashboardLink = screen.getByRole('link', { name: /painel/i })
    expect(dashboardLink.className).not.toContain('active')
  })

  it('mostra o nome do usuário na sidebar', () => {
    render(<Sidebar user={BASE_USER} isAdmin={false} />)
    expect(screen.getByText('Alice')).toBeInTheDocument()
  })

  it('fallback para email quando firstName é null', () => {
    render(<Sidebar user={{ firstName: null, email: 'bob@dasa.com.br' }} isAdmin={false} />)
    expect(screen.getByText('bob@dasa.com.br')).toBeInTheDocument()
  })
})
