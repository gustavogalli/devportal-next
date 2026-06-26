import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: refreshMock }) }))

import { PartnerAccessEditor } from './PartnerAccessEditor'
import { defaultPartnerAccessConfig } from '@/lib/partnerAccess'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  refreshMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('PartnerAccessEditor', () => {
  it('pré-preenche o textarea com o JSON da config', () => {
    render(<PartnerAccessEditor initialConfig={defaultPartnerAccessConfig()} />)
    const textarea = screen.getByLabelText('Configuração de partner-access em JSON') as HTMLTextAreaElement
    expect(textarea.value).toContain('"fallbackMode"')
  })

  it('POSTa { config } em /admin/partner-access e mostra a mensagem do backend + refresh', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ message: 'Matriz dominio/grupo salva no Cloud SQL.', durability: 'cloud_sql' }),
    })
    render(<PartnerAccessEditor initialConfig={defaultPartnerAccessConfig()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Salvar matriz' }))

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/admin/partner-access')
    const sent = JSON.parse(init.body)
    expect(sent).toHaveProperty('config')
    expect(sent.config).toHaveProperty('access')
    expect(await screen.findByText('Matriz dominio/grupo salva no Cloud SQL.')).toBeInTheDocument()
    expect(refreshMock).toHaveBeenCalled()
  })

  it('não chama o backend quando o JSON é inválido', async () => {
    render(<PartnerAccessEditor initialConfig={defaultPartnerAccessConfig()} />)
    const textarea = screen.getByLabelText('Configuração de partner-access em JSON')
    await userEvent.clear(textarea)
    await userEvent.type(textarea, 'not valid json at all')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar matriz' }))

    expect(await screen.findByText(/JSON inválido/)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('mostra a mensagem de erro do backend (422)', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ message: 'Validacao Zod do partner-access falhou.' }) })
    render(<PartnerAccessEditor initialConfig={defaultPartnerAccessConfig()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Salvar matriz' }))
    expect(await screen.findByText('Validacao Zod do partner-access falhou.')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
    // O loading é resetado mesmo no erro — o botão volta a permitir retry.
    expect(screen.getByRole('button', { name: 'Salvar matriz' })).not.toBeDisabled()
  })
})
