import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { CatalogBrowser } from './CatalogBrowser'
import type { CatalogItem } from '@/lib/catalogService'

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: '1',
    slug: 'api-um',
    title: 'API Um',
    summary: 'Resumo um',
    apiProducts: ['produto-a'],
    categories: ['Pagamentos'],
    updatedAt: '2026-06-25',
    alias: '/api-um',
    specUrl: null,
    imageUrl: null,
    ...overrides,
  }
}

const items: CatalogItem[] = [
  makeItem({ id: '1', slug: 'pix', title: 'API de Pix', categories: ['Pagamentos'], apiProducts: ['pix-product'] }),
  makeItem({ id: '2', slug: 'agenda', title: 'API de Agendamento', categories: ['Agenda'], summary: 'marcar exames', apiProducts: ['agenda-product'] }),
  makeItem({ id: '3', slug: 'lab', title: 'API de Laboratório', categories: ['Resultados'], summary: 'laudos', apiProducts: ['lab-product'] }),
]

describe('CatalogBrowser', () => {
  it('renderiza todos os itens e o contador', () => {
    render(<CatalogBrowser items={items} />)
    expect(screen.getByRole('heading', { name: 'API de Pix' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'API de Agendamento' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'API de Laboratório' })).toBeInTheDocument()
    expect(screen.getByText('3 de 3 APIs')).toBeInTheDocument()
  })

  it('filtra por texto (nome/resumo/categoria/product)', async () => {
    render(<CatalogBrowser items={items} />)
    await userEvent.type(screen.getByRole('searchbox'), 'exames')
    expect(screen.getByRole('heading', { name: 'API de Agendamento' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'API de Pix' })).not.toBeInTheDocument()
    expect(screen.getByText('1 de 3 APIs')).toBeInTheDocument()
  })

  it('filtra por categoria via chip', async () => {
    render(<CatalogBrowser items={items} />)
    await userEvent.click(screen.getByRole('button', { name: 'Resultados' }))
    expect(screen.getByRole('heading', { name: 'API de Laboratório' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'API de Pix' })).not.toBeInTheDocument()
    expect(screen.getByText('1 de 3 APIs')).toBeInTheDocument()
  })

  it('expõe um grupo de filtro por product', () => {
    render(<CatalogBrowser items={items} />)
    expect(
      screen.getByRole('group', { name: /filtrar por product/i }),
    ).toBeInTheDocument()
  })

  it('filtra por product via chip', async () => {
    render(<CatalogBrowser items={items} />)
    await userEvent.click(screen.getByRole('button', { name: 'pix-product' }))
    expect(screen.getByRole('heading', { name: 'API de Pix' })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'API de Agendamento' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('1 de 3 APIs')).toBeInTheDocument()
  })

  it('combina categoria e product como interseção (AND)', async () => {
    render(<CatalogBrowser items={items} />)
    await userEvent.click(screen.getByRole('button', { name: 'Pagamentos' }))
    await userEvent.click(screen.getByRole('button', { name: 'pix-product' }))
    expect(screen.getByRole('heading', { name: 'API de Pix' })).toBeInTheDocument()
    expect(screen.getByText('1 de 3 APIs')).toBeInTheDocument()
    // Pagamentos + agenda-product = interseção vazia (prova o AND entre facetas).
    await userEvent.click(screen.getByRole('button', { name: 'agenda-product' }))
    expect(screen.getByText('0 de 3 APIs')).toBeInTheDocument()
  })

  it('limpa todos os filtros via "Limpar filtros"', async () => {
    render(<CatalogBrowser items={items} />)
    // Sem filtro ativo, o botão não aparece.
    expect(screen.queryByRole('button', { name: /limpar filtros/i })).toBeNull()
    // Aplica busca + categoria + product.
    await userEvent.type(screen.getByRole('searchbox'), 'pix')
    await userEvent.click(screen.getByRole('button', { name: 'Pagamentos' }))
    await userEvent.click(screen.getByRole('button', { name: 'pix-product' }))
    expect(screen.getByText('1 de 3 APIs')).toBeInTheDocument()
    // Limpa: volta a todos os itens.
    await userEvent.click(screen.getByRole('button', { name: /limpar filtros/i }))
    expect(screen.getByText('3 de 3 APIs')).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.queryByRole('button', { name: /limpar filtros/i })).toBeNull()
  })

  it('lida com lista de itens vazia sem quebrar (sem chips/contagem 0)', () => {
    render(<CatalogBrowser items={[]} />)
    expect(screen.getByText('0 de 0 APIs')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /filtrar por categoria/i })).toBeNull()
    expect(screen.queryByRole('group', { name: /filtrar por product/i })).toBeNull()
  })

  it('mostra estado vazio quando nada corresponde', async () => {
    render(<CatalogBrowser items={items} />)
    await userEvent.type(screen.getByRole('searchbox'), 'inexistente-zzz')
    expect(screen.getByText(/nenhuma api corresponde ao filtro/i)).toBeInTheDocument()
    expect(screen.getByText('0 de 3 APIs')).toBeInTheDocument()
  })
})
