import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Home, { metadata } from './page'

// Home é Server Component síncrono (sem fetch / sem async APIs) — RTL renderiza
// direto. Phase 3 Wave 12 batch 1 (re)entregue 2026-06-19: substitui o teste do
// placeholder Phase 1 pelo da Home portada (hero + fluxo + 4 feature cards).
describe('Home page', () => {
  it('renderiza o heading principal do hero', () => {
    render(<Home />)
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /APIs de saúde para integrar/i,
      }),
    ).toBeInTheDocument()
  })

  it('tem CTA "Entrar para explorar APIs" apontando para /signin', () => {
    render(<Home />)
    expect(
      screen.getByRole('link', { name: /Entrar para explorar APIs/i }),
    ).toHaveAttribute('href', '/signin')
  })

  it('tem link "Ver catálogo" apontando para /apis', () => {
    render(<Home />)
    expect(screen.getByRole('link', { name: /Ver catálogo/i })).toHaveAttribute(
      'href',
      '/apis',
    )
  })

  it('renderiza exatamente 4 feature cards (headings nível 2)', () => {
    render(<Home />)
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(4)
  })

  it('inclui o passo de sandbox seguro no fluxo de trabalho', () => {
    render(<Home />)
    expect(
      screen.getByText(/Teste endpoints pelo sandbox seguro/i),
    ).toBeInTheDocument()
  })

  it('exporta metadata própria (título "Início" + description)', () => {
    expect(metadata.title).toBe('Início')
    expect(typeof metadata.description).toBe('string')
    expect(metadata.description).toBeTruthy()
  })
})
