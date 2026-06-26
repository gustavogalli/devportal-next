import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { pathnameMock } = vi.hoisted(() => ({ pathnameMock: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => pathnameMock() }))

import { AdminNav } from './AdminNav'

const store = new Map<string, string>()
const localStorageMock = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
  clear: () => store.clear(),
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  get length() {
    return store.size
  },
}

beforeEach(() => {
  pathnameMock.mockReset()
  pathnameMock.mockReturnValue('/admin')
  store.clear()
  Object.defineProperty(window, 'localStorage', { value: localStorageMock, configurable: true })
})
afterEach(() => vi.clearAllMocks())

describe('AdminNav', () => {
  it('renderiza os itens de navegação e as ações rápidas', () => {
    render(<AdminNav />)
    expect(screen.getByRole('link', { name: 'Visão geral' })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('link', { name: 'Catálogo de API' })).toHaveAttribute(
      'href',
      '/admin/catalog',
    )
    expect(screen.getByRole('link', { name: '+ Novo API Doc' })).toHaveAttribute(
      'href',
      '/admin/catalog/new',
    )
  })

  it('a busca filtra as áreas administrativas', async () => {
    render(<AdminNav />)
    await userEvent.type(screen.getByRole('searchbox'), 'pessoas')
    expect(screen.getByRole('link', { name: 'Acesso de parceiros' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pessoas' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Visão geral' })).not.toBeInTheDocument()
  })

  it('recolher esconde a busca e mostra o botão de expandir', async () => {
    render(<AdminNav />)
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /recolher navegação/i }))
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /expandir navegação/i })).toBeInTheDocument()
  })

  it('favoritar um item adiciona ao grupo Favoritos e persiste no localStorage', async () => {
    render(<AdminNav />)
    await userEvent.click(
      screen.getByRole('button', { name: /adicionar pessoas aos favoritos/i }),
    )
    const favGroup = screen.getByRole('navigation', { name: 'Favoritos' })
    expect(within(favGroup).getByRole('link', { name: 'Pessoas' })).toBeInTheDocument()
    const stored = window.localStorage.getItem('dasa-admin-favorites')
    expect(stored).toContain('/admin/users')
  })

  it('marca o item ativo conforme o pathname', () => {
    pathnameMock.mockReturnValue('/admin/catalog')
    render(<AdminNav />)
    expect(screen.getByRole('link', { name: 'Catálogo de API' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
})
