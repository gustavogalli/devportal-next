import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import { NewCatalogContent } from './page'

describe('New catalog page (/admin/catalog/new)', () => {
  it('renderiza o editor de criação', () => {
    render(<NewCatalogContent />)
    expect(screen.getByText('Novo API Doc')).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Criar API Doc' })).toBeInTheDocument()
  })
})
