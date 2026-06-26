import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NewContentContent } from './page'

// ContentEditor é client (useRouter) → mock de next/navigation.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

describe('Admin novo conteúdo (/admin/content/new)', () => {
  it('renderiza o editor em modo create (com seletor de tipo)', () => {
    render(<NewContentContent />)
    expect(screen.getByRole('heading', { name: /novo conteúdo/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/título/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/tipo/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /criar conteúdo/i })).toBeInTheDocument()
  })
})
