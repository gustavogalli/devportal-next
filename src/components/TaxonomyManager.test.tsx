import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TaxonomyManager } from './TaxonomyManager'
import { postJson, putJson, deleteJson } from '@/lib/portalMutation'
import type { Term, Vocabulary } from '@/lib/taxonomy/store'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock }) }))
vi.mock('@/lib/portalMutation', () => ({ postJson: vi.fn(), putJson: vi.fn(), deleteJson: vi.fn() }))

const refreshMock = vi.fn()
const mockPost = vi.mocked(postJson)
const mockPut = vi.mocked(putJson)
const mockDelete = vi.mocked(deleteJson)

const vocab = (o: Partial<Vocabulary>): Vocabulary => ({
  id: 'v1', machineName: 'areas', label: 'Áreas', description: '', createdAt: '', updatedAt: '', ...o,
})
const term = (o: Partial<Term>): Term => ({
  id: 't1', vocabularyId: 'v1', parentId: null, name: 'Saúde', slug: 'saude',
  description: '', weight: 0, createdAt: '', updatedAt: '', ...o,
})

describe('TaxonomyManager', () => {
  beforeEach(() => {
    refreshMock.mockReset()
    mockPost.mockReset().mockResolvedValue({ ok: true, status: 201, data: {} })
    mockPut.mockReset().mockResolvedValue({ ok: true, status: 200, data: {} })
    mockDelete.mockReset().mockResolvedValue({ ok: true, status: 204, data: {} })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('cria vocabulário (POST + refresh)', async () => {
    const user = userEvent.setup()
    render(<TaxonomyManager vocabularies={[]} terms={[]} />)
    await user.type(screen.getByLabelText(/nome do novo vocabulário/i), 'Categorias')
    await user.click(screen.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(mockPost).toHaveBeenCalled())
    expect(mockPost).toHaveBeenCalledWith('/api/portal/admin/taxonomy/vocabularies', { label: 'Categorias' })
    expect(refreshMock).toHaveBeenCalled()
  })

  it('renderiza a árvore de termos do vocabulário selecionado', () => {
    render(
      <TaxonomyManager
        vocabularies={[vocab({})]}
        terms={[
          term({ id: 'pai', name: 'Exames', slug: 'exames' }),
          term({ id: 'filho', name: 'Imagem', parentId: 'pai', slug: 'imagem' }),
        ]}
      />,
    )
    // O slug (/exames, /imagem) só aparece na árvore (o <option> mostra só o nome).
    expect(screen.getByText('/exames')).toBeInTheDocument()
    expect(screen.getByText('/imagem')).toBeInTheDocument()
  })

  it('cria termo com pai selecionado (POST inclui parentId)', async () => {
    const user = userEvent.setup()
    render(<TaxonomyManager vocabularies={[vocab({})]} terms={[term({ id: 'pai', name: 'Exames' })]} />)
    await user.type(screen.getByLabelText(/nome do novo termo/i), 'Imagem')
    await user.selectOptions(screen.getByLabelText(/termo-pai/i), 'pai')
    await user.click(screen.getByRole('button', { name: /adicionar termo/i }))
    await waitFor(() => expect(mockPost).toHaveBeenCalled())
    expect(mockPost).toHaveBeenCalledWith('/api/portal/admin/taxonomy/terms', {
      vocabularyId: 'v1',
      name: 'Imagem',
      parentId: 'pai',
    })
  })

  it('excluir termo chama DELETE', async () => {
    const user = userEvent.setup()
    render(<TaxonomyManager vocabularies={[vocab({})]} terms={[term({})]} />)
    await user.click(screen.getByRole('button', { name: /excluir termo saúde/i }))
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('/api/portal/admin/taxonomy/terms/t1'))
  })

  it('promover a raiz chama PUT parentId=null', async () => {
    const user = userEvent.setup()
    render(
      <TaxonomyManager
        vocabularies={[vocab({})]}
        terms={[term({ id: 'pai', name: 'Exames' }), term({ id: 'filho', name: 'Imagem', parentId: 'pai' })]}
      />,
    )
    await user.click(screen.getByRole('button', { name: /promover a raiz/i }))
    await waitFor(() =>
      expect(mockPut).toHaveBeenCalledWith('/api/portal/admin/taxonomy/terms/filho', { parentId: null }),
    )
  })

  it('mostra erro do backend (ex.: ciclo)', async () => {
    mockPost.mockResolvedValue({ ok: false, status: 422, data: { message: 'Hierarquia cria um ciclo.' } })
    const user = userEvent.setup()
    render(<TaxonomyManager vocabularies={[vocab({})]} terms={[]} />)
    await user.type(screen.getByLabelText(/nome do novo termo/i), 'X')
    await user.click(screen.getByRole('button', { name: /adicionar termo/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ciclo')
  })
})
