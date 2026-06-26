import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RolesManager } from './RolesManager'
import { postJson, putJson, deleteJson } from '@/lib/portalMutation'
import type { Role } from '@/lib/access/rolesStore'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock }) }))
vi.mock('@/lib/portalMutation', () => ({ postJson: vi.fn(), putJson: vi.fn(), deleteJson: vi.fn() }))

const refreshMock = vi.fn()
const mockPost = vi.mocked(postJson)
const mockPut = vi.mocked(putJson)
const mockDelete = vi.mocked(deleteJson)

const role = (o: Partial<Role>): Role => ({
  id: 'r1', machineName: 'editor', label: 'Editor', description: '', permissions: ['content.edit'],
  isSystem: false, weight: 0, createdAt: '', updatedAt: '', ...o,
})

describe('RolesManager', () => {
  beforeEach(() => {
    refreshMock.mockReset()
    mockPost.mockReset().mockResolvedValue({ ok: true, status: 201, data: {} })
    mockPut.mockReset().mockResolvedValue({ ok: true, status: 200, data: {} })
    mockDelete.mockReset().mockResolvedValue({ ok: true, status: 204, data: {} })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('cria papel (POST + refresh)', async () => {
    const user = userEvent.setup()
    render(<RolesManager roles={[]} />)
    await user.type(screen.getByLabelText(/nome do novo papel/i), 'Revisor')
    await user.click(screen.getByRole('button', { name: /criar papel/i }))
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/api/portal/admin/roles', { label: 'Revisor' }))
    expect(refreshMock).toHaveBeenCalled()
  })

  it('edita permissões: abre, marca e salva (PUT)', async () => {
    const user = userEvent.setup()
    render(<RolesManager roles={[role({})]} />)
    await user.click(screen.getByRole('button', { name: 'Permissões' }))
    // marca "Criar conteúdo"
    await user.click(screen.getByLabelText(/criar conteúdo/i))
    await user.click(screen.getByRole('button', { name: /salvar permissões/i }))
    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [path, body] = mockPut.mock.calls[0]!
    expect(path).toBe('/api/portal/admin/roles/r1')
    expect((body as { permissions: string[] }).permissions).toEqual(
      expect.arrayContaining(['content.edit', 'content.create']),
    )
  })

  it('administrator: checkboxes travadas, sem botão salvar', async () => {
    const user = userEvent.setup()
    render(
      <RolesManager
        roles={[role({ id: 'adm', machineName: 'administrator', label: 'Administrador', isSystem: true, permissions: ['content.edit'] })]}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Permissões' }))
    expect(screen.getByText(/mantém todas as permissões/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /salvar permissões/i })).not.toBeInTheDocument()
  })

  it('papel de sistema não mostra botão excluir', () => {
    render(<RolesManager roles={[role({ isSystem: true, label: 'Autenticado' })]} />)
    expect(screen.queryByRole('button', { name: /excluir papel/i })).not.toBeInTheDocument()
  })

  it('exclui papel custom (DELETE)', async () => {
    const user = userEvent.setup()
    render(<RolesManager roles={[role({})]} />)
    await user.click(screen.getByRole('button', { name: /excluir papel editor/i }))
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('/api/portal/admin/roles/r1'))
  })
})
