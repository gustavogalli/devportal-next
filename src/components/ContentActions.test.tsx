import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContentActions } from './ContentActions'
import { putJson, deleteJson } from '@/lib/portalMutation'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: refreshMock }) }))
vi.mock('@/lib/portalMutation', () => ({ putJson: vi.fn(), deleteJson: vi.fn() }))

const refreshMock = vi.fn()
const mockPut = vi.mocked(putJson)
const mockDelete = vi.mocked(deleteJson)

describe('ContentActions', () => {
  beforeEach(() => {
    refreshMock.mockReset()
    mockPut.mockReset()
    mockDelete.mockReset()
    mockPut.mockResolvedValue({ ok: true, status: 200, data: {} })
    mockDelete.mockResolvedValue({ ok: true, status: 204, data: {} })
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('rascunho → botão Publicar (PUT status=published) + refresh', async () => {
    const user = userEvent.setup()
    render(<ContentActions id="c-1" status="draft" />)
    await user.click(screen.getByRole('button', { name: 'Publicar' }))
    await waitFor(() => expect(mockPut).toHaveBeenCalledWith('/api/portal/admin/content/c-1', { status: 'published' }))
    expect(refreshMock).toHaveBeenCalled()
  })

  it('publicado → botão Despublicar (PUT status=draft)', async () => {
    const user = userEvent.setup()
    render(<ContentActions id="c-2" status="published" />)
    await user.click(screen.getByRole('button', { name: 'Despublicar' }))
    await waitFor(() => expect(mockPut).toHaveBeenCalledWith('/api/portal/admin/content/c-2', { status: 'draft' }))
  })

  it('rascunho → também oferece "Enviar para revisão" (PUT status=review)', async () => {
    const user = userEvent.setup()
    render(<ContentActions id="c-4" status="draft" />)
    await user.click(screen.getByRole('button', { name: 'Enviar para revisão' }))
    await waitFor(() => expect(mockPut).toHaveBeenCalledWith('/api/portal/admin/content/c-4', { status: 'review' }))
  })

  it('em revisão → Publicar e Voltar a rascunho', async () => {
    const user = userEvent.setup()
    render(<ContentActions id="c-5" status="review" />)
    expect(screen.getByRole('button', { name: 'Publicar' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Voltar a rascunho' }))
    await waitFor(() => expect(mockPut).toHaveBeenCalledWith('/api/portal/admin/content/c-5', { status: 'draft' }))
  })

  it('agendado → Publicar agora e Cancelar agendamento', async () => {
    const user = userEvent.setup()
    render(<ContentActions id="c-6" status="scheduled" />)
    await user.click(screen.getByRole('button', { name: 'Publicar agora' }))
    await waitFor(() => expect(mockPut).toHaveBeenCalledWith('/api/portal/admin/content/c-6', { status: 'published' }))
  })

  it('excluir só age após confirmação', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const user = userEvent.setup()
    render(<ContentActions id="c-3" status="draft" />)
    await user.click(screen.getByRole('button', { name: 'Excluir' }))
    expect(mockDelete).not.toHaveBeenCalled()

    confirmSpy.mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('/api/portal/admin/content/c-3'))
    expect(refreshMock).toHaveBeenCalled()
  })
})
