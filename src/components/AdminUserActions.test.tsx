import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: refreshMock }) }))

import { AdminUserActions } from './AdminUserActions'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  refreshMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('AdminUserActions', () => {
  it('pending → mostra o botão Aprovar e posta em /approve + refresh', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ user: {} }) })
    render(<AdminUserActions userId="u-1" status="pending" />)

    const btn = screen.getByRole('button', { name: 'Aprovar' })
    await userEvent.click(btn)

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/admin/users/u-1/approve')
    expect(init.method).toBe('POST')
    expect(refreshMock).toHaveBeenCalled()
  })

  it('active → mostra o botão Bloquear e posta em /block', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ user: {} }) })
    render(<AdminUserActions userId="u-2" status="active" />)

    expect(screen.queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Bloquear' }))

    expect(fetchMock.mock.calls[0]![0]).toBe('/api/portal/admin/users/u-2/block')
    expect(refreshMock).toHaveBeenCalled()
  })

  it('blocked → mostra o botão Desbloquear e posta em /unblock', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ user: {} }) })
    render(<AdminUserActions userId="u-3" status="blocked" />)

    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/portal/admin/users/u-3/unblock')
    expect(refreshMock).toHaveBeenCalled()
  })

  it('mostra a mensagem de erro do backend e NÃO dá refresh', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ message: 'Estado inválido para aprovar.' }),
    })
    render(<AdminUserActions userId="u-1" status="pending" />)

    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }))

    expect(await screen.findByText('Estado inválido para aprovar.')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
    // botão volta a habilitar p/ retry
    expect(screen.getByRole('button', { name: 'Aprovar' })).not.toBeDisabled()
  })

  it('mostra erro de rede quando o fetch lança', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'))
    render(<AdminUserActions userId="u-1" status="pending" />)
    await userEvent.click(screen.getByRole('button', { name: 'Aprovar' }))
    expect(await screen.findByText(/rede/i)).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })
})
