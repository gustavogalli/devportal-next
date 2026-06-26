import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminExtendContent } from './page'
import { bffJson } from '@/lib/bffClient'

vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const mockBffJson = vi.mocked(bffJson)

describe('Admin Extensões (/admin/extend)', () => {
  beforeEach(() => mockBffJson.mockReset())

  it('carrega e renderiza os módulos', async () => {
    mockBffJson.mockResolvedValue({
      modules: [
        { machineName: 'taxonomy', label: 'Taxonomia', description: 'd', category: 'Conteúdo', core: false, defaultEnabled: true, enabled: true },
      ],
    })
    render(await AdminExtendContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/extensions')
    expect(screen.getByText('Taxonomia')).toBeInTheDocument()
  })

  it('erro → painel indisponível', async () => {
    // rejeita a chamada de carga (catch); o segundo mock evita unhandled rejection no tracking do vi.fn.
    mockBffJson.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ modules: [] })
    render(await AdminExtendContent())
    expect(screen.getByText(/indispon[íi]ve/i)).toBeInTheDocument()
  })
})
