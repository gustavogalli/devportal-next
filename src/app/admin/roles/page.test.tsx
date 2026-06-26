import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminRolesContent } from './page'
import { bffJson } from '@/lib/bffClient'

vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const mockBffJson = vi.mocked(bffJson)

describe('Admin Papéis (/admin/roles)', () => {
  beforeEach(() => mockBffJson.mockReset())

  it('carrega e renderiza os papéis', async () => {
    mockBffJson.mockResolvedValue({
      roles: [
        { id: 'r1', machineName: 'editor', label: 'Editor', description: '', permissions: ['content.edit'], isSystem: false, weight: 0, createdAt: '', updatedAt: '' },
      ],
    })
    render(await AdminRolesContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/roles')
    expect(screen.getByText('Editor')).toBeInTheDocument()
  })

  it('erro → painel indisponível', async () => {
    // rejeita a chamada de carga (catch); o segundo mock evita unhandled rejection no tracking do vi.fn.
    mockBffJson.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ roles: [] })
    render(await AdminRolesContent())
    expect(screen.getByText(/indispon[íi]ve/i)).toBeInTheDocument()
  })
})
