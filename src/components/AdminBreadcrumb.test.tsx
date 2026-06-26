import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { pathnameMock } = vi.hoisted(() => ({ pathnameMock: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => pathnameMock() }))

import { AdminBreadcrumb } from './AdminBreadcrumb'

beforeEach(() => pathnameMock.mockReset())
afterEach(() => vi.clearAllMocks())

describe('AdminBreadcrumb', () => {
  it('não renderiza fora de /admin', () => {
    pathnameMock.mockReturnValue('/dashboard')
    const { container } = render(<AdminBreadcrumb />)
    expect(container.querySelector('.admin-breadcrumb')).toBeNull()
  })

  it('em /admin mostra só "Administração" como página atual', () => {
    pathnameMock.mockReturnValue('/admin')
    render(<AdminBreadcrumb />)
    const current = screen.getByText('Administração')
    expect(current).toHaveAttribute('aria-current', 'page')
  })

  it('em /admin/catalog/new monta a trilha com links e o último sem link', () => {
    pathnameMock.mockReturnValue('/admin/catalog/new')
    render(<AdminBreadcrumb />)
    expect(screen.getByRole('link', { name: 'Administração' })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('link', { name: 'Catálogo de API' })).toHaveAttribute(
      'href',
      '/admin/catalog',
    )
    const last = screen.getByText('Novo')
    expect(last).toHaveAttribute('aria-current', 'page')
    expect(last.closest('a')).toBeNull()
  })
})
