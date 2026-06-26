import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ExtensionsManager } from './ExtensionsManager'
import { postJson } from '@/lib/portalMutation'
import type { ModuleState } from '@/lib/modules/store'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock }) }))
vi.mock('@/lib/portalMutation', () => ({ postJson: vi.fn() }))

const refreshMock = vi.fn()
const mockPost = vi.mocked(postJson)

const mod = (o: Partial<ModuleState>): ModuleState => ({
  machineName: 'taxonomy', label: 'Taxonomia', description: 'desc', category: 'Conteúdo',
  core: false, defaultEnabled: true, enabled: true, ...o,
})

describe('ExtensionsManager', () => {
  beforeEach(() => {
    refreshMock.mockReset()
    mockPost.mockReset().mockResolvedValue({ ok: true, status: 200, data: {} })
  })

  it('desliga um módulo opcional (POST + refresh)', async () => {
    const user = userEvent.setup()
    render(<ExtensionsManager modules={[mod({})]} />)
    await user.click(screen.getByLabelText(/desativar taxonomia/i))
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/api/portal/admin/extensions', {
        machineName: 'taxonomy',
        enabled: false,
      }),
    )
    expect(refreshMock).toHaveBeenCalled()
  })

  it('módulo core: checkbox desabilitado', () => {
    render(<ExtensionsManager modules={[mod({ machineName: 'catalog', label: 'Catálogo', core: true })]} />)
    expect(screen.getByLabelText(/desativar catálogo/i)).toBeDisabled()
    expect(screen.getByText('essencial')).toBeInTheDocument()
  })

  it('mostra erro do backend', async () => {
    mockPost.mockResolvedValue({ ok: false, status: 422, data: { message: 'Módulo essencial não pode ser desativado.' } })
    const user = userEvent.setup()
    render(<ExtensionsManager modules={[mod({})]} />)
    await user.click(screen.getByLabelText(/desativar taxonomia/i))
    expect(await screen.findByRole('alert')).toHaveTextContent('essencial')
  })
})
