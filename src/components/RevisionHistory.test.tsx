import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RevisionHistory } from './RevisionHistory'
import { postJson } from '@/lib/portalMutation'
import type { ContentRevisionSummary } from '@/lib/content/store'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock }) }))
vi.mock('@/lib/portalMutation', () => ({ postJson: vi.fn() }))

const refreshMock = vi.fn()
const mockPost = vi.mocked(postJson)

function rev(o: Partial<ContentRevisionSummary> = {}): ContentRevisionSummary {
  return {
    id: 'rev-1', contentId: 'c-1', revision: 1, title: 'T', summary: '', slug: 's',
    status: 'draft', scheduledFor: null, editorId: 'admin', note: 'Criação',
    createdAt: '2026-06-25T00:00:00.000Z', ...o,
  }
}

describe('RevisionHistory', () => {
  beforeEach(() => {
    refreshMock.mockReset()
    mockPost.mockReset()
    mockPost.mockResolvedValue({ ok: true, status: 200, data: {} })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('lista vazia → mensagem "nenhuma revisão"', () => {
    render(<RevisionHistory contentId="c-1" revisions={[]} />)
    expect(screen.getByText(/nenhuma revisão/i)).toBeInTheDocument()
  })

  it('a revisão mais nova é "atual" (sem botão reverter)', () => {
    render(
      <RevisionHistory
        contentId="c-1"
        revisions={[rev({ id: 'r2', revision: 2, note: 'Atualização' }), rev({ id: 'r1', revision: 1 })]}
      />,
    )
    expect(screen.getByText('atual')).toBeInTheDocument()
    // Só a revisão antiga tem botão reverter.
    expect(screen.getAllByRole('button', { name: /reverter/i })).toHaveLength(1)
  })

  it('reverter POSTa em /revert com o revisionId e atualiza', async () => {
    const user = userEvent.setup()
    render(
      <RevisionHistory
        contentId="c-1"
        revisions={[rev({ id: 'r2', revision: 2 }), rev({ id: 'r1', revision: 1 })]}
      />,
    )
    await user.click(screen.getByRole('button', { name: /reverter/i }))
    await waitFor(() => expect(mockPost).toHaveBeenCalled())
    expect(mockPost).toHaveBeenCalledWith('/api/portal/admin/content/c-1/revert', { revisionId: 'r1' })
    expect(refreshMock).toHaveBeenCalled()
  })

  it('não reverte quando o usuário cancela o confirm', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const user = userEvent.setup()
    render(
      <RevisionHistory
        contentId="c-1"
        revisions={[rev({ id: 'r2', revision: 2 }), rev({ id: 'r1', revision: 1 })]}
      />,
    )
    await user.click(screen.getByRole('button', { name: /reverter/i }))
    expect(mockPost).not.toHaveBeenCalled()
  })
})
