import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import CatalogPage from './page'

// Catálogo de Produtos (/catalog) — Server Component síncrono (dados semente),
// renderiza direto no RTL.

describe('CatalogPage', () => {
  it('renderiza o título e a descrição da página', () => {
    render(<CatalogPage />)
    expect(
      screen.getByRole('heading', { level: 1, name: /catálogo de produtos/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/página operacional dedicada/i)).toBeInTheDocument()
  })

  it('renderiza os dois produtos do catálogo', () => {
    render(<CatalogPage />)
    expect(screen.getByRole('heading', { name: /agendamento de exames/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /resultado de exames/i })).toBeInTheDocument()
  })

  it('mostra o badge "Ativo" e o CTA desabilitado de credenciais no produto ativo', () => {
    render(<CatalogPage />)
    const card = screen
      .getByRole('heading', { name: /agendamento de exames/i })
      .closest('article') as HTMLElement
    expect(within(card).getByText(/^ativo$/i)).toBeInTheDocument()
    const cta = within(card).getByRole('button', { name: /credenciais ativadas/i })
    expect(cta).toBeDisabled()
  })

  it('mostra "Não contratado" e o CTA "Entrar em contato" no produto não contratado', () => {
    render(<CatalogPage />)
    const card = screen
      .getByRole('heading', { name: /resultado de exames/i })
      .closest('article') as HTMLElement
    expect(within(card).getByText(/não contratado/i)).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /entrar em contato/i })).toHaveAttribute(
      'href',
      '/contact',
    )
  })

  it('mostra as tags, o número de APIs e o link "Ver produto"', () => {
    render(<CatalogPage />)
    const card = screen
      .getByRole('heading', { name: /agendamento de exames/i })
      .closest('article') as HTMLElement
    expect(within(card).getByText('agendamento')).toBeInTheDocument()
    expect(within(card).getByText('consulta')).toBeInTheDocument()
    expect(within(card).getByText(/apis incluídas/i)).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /ver produto/i })).toHaveAttribute('href', '/apis')
  })
})
