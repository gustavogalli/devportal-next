import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import SkipLink from './SkipLink'

// F5.4 — SkipLink (WCAG 2.4.1 Bypass Blocks).
// Âncora pura que leva ao <main id="main-content"> dos shells (AuthAwareShell).

describe('SkipLink', () => {
  it('renderiza um link com nome acessível de pular para o conteúdo', () => {
    render(<SkipLink />)
    expect(
      screen.getByRole('link', { name: /pular para o conteúdo/i }),
    ).toBeInTheDocument()
  })

  it('aponta para o landmark do conteúdo principal (#main-content)', () => {
    render(<SkipLink />)
    expect(screen.getByRole('link', { name: /pular para o conteúdo/i })).toHaveAttribute(
      'href',
      '#main-content',
    )
  })

  it('usa a classe .skip-link (escondido fora da tela até receber foco)', () => {
    render(<SkipLink />)
    expect(screen.getByRole('link', { name: /pular para o conteúdo/i })).toHaveClass(
      'skip-link',
    )
  })
})
