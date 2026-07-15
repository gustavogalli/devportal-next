import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Sidebar interna — Client Component (usa usePathname). Mockamos next/navigation
// e next-auth/react (a Sidebar renderiza o SignOutButton no rodapé).

const { usePathnameMock, signOutMock } = vi.hoisted(() => ({
  usePathnameMock: vi.fn(() => '/catalog'),
  signOutMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({ usePathname: usePathnameMock }))
vi.mock('next-auth/react', () => ({ signOut: signOutMock }))

import Sidebar from './Sidebar'

describe('Sidebar', () => {
  beforeEach(() => {
    usePathnameMock.mockReturnValue('/catalog')
  })

  it('renderiza os itens principais do menu com os hrefs corretos', () => {
    render(<Sidebar isAdmin={false} />)
    expect(screen.getByRole('link', { name: /produtos/i })).toHaveAttribute('href', '/catalog')
    expect(screen.getByRole('link', { name: /aplicações/i })).toHaveAttribute('href', '/apps')
    expect(screen.getByRole('link', { name: /^apis$/i })).toHaveAttribute('href', '/apis')
    expect(screen.getByRole('link', { name: /perfil/i })).toHaveAttribute('href', '/profile')
    expect(screen.getByRole('link', { name: /termos/i })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: /ajuda/i })).toHaveAttribute('href', '/faq')
  })

  it('mostra o botão de logout "Sair"', () => {
    render(<Sidebar isAdmin={false} />)
    expect(screen.getByRole('button', { name: /sair/i })).toBeInTheDocument()
  })

  it('mostra a seção admin quando isAdmin=true', () => {
    render(<Sidebar isAdmin={true} />)
    expect(screen.getByRole('link', { name: /visão geral admin/i })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('link', { name: /catálogo admin/i })).toHaveAttribute('href', '/admin/catalog')
    expect(screen.getByRole('link', { name: /acesso de parceiros/i })).toHaveAttribute('href', '/admin/partner-access')
  })

  it('NÃO mostra a seção admin quando isAdmin=false', () => {
    render(<Sidebar isAdmin={false} />)
    expect(screen.queryByRole('link', { name: /visão geral admin/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /catálogo admin/i })).not.toBeInTheDocument()
  })

  it('aplica classe "active" no link da rota atual', () => {
    usePathnameMock.mockReturnValue('/catalog')
    render(<Sidebar isAdmin={false} />)
    const produtos = screen.getByRole('link', { name: /produtos/i })
    expect(produtos.className).toContain('active')
    expect(produtos).toHaveAttribute('aria-current', 'page')
    const perfil = screen.getByRole('link', { name: /perfil/i })
    expect(perfil.className).not.toContain('active')
  })
})
