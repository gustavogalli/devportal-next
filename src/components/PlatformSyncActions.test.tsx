import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlatformSyncActions } from './PlatformSyncActions'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('PlatformSyncActions', () => {
  it('dispara discovery em dry-run e mostra sucesso', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ message: 'ok' }) })
    const onDone = vi.fn()
    render(<PlatformSyncActions onDone={onDone} />)

    await userEvent.click(screen.getByRole('button', { name: /rodar discovery/i }))

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/admin/platform-sync/discovery')
    expect(JSON.parse(init.body)).toEqual({ dryRun: true })
    expect(await screen.findByText('Discovery (dry-run) concluído.')).toBeInTheDocument()
    expect(onDone).toHaveBeenCalled()
  })

  it('dispara reconcile e mostra sucesso', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ message: 'ok' }) })
    render(<PlatformSyncActions />)
    await userEvent.click(screen.getByRole('button', { name: /reconciliar/i }))
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/portal/admin/platform-sync/audit/reconcile')
    expect(await screen.findByText('Reconciliação concluída.')).toBeInTheDocument()
  })

  it('mostra a mensagem de erro do backend quando a ação falha (ex.: 409 apply gated)', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ message: 'apply bloqueado' }) })
    render(<PlatformSyncActions />)
    await userEvent.click(screen.getByRole('button', { name: /rodar discovery/i }))
    expect(await screen.findByText('apply bloqueado')).toBeInTheDocument()
  })

  it('mostra erro de rede quando o fetch rejeita', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'))
    render(<PlatformSyncActions />)
    await userEvent.click(screen.getByRole('button', { name: /reconciliar/i }))
    expect(await screen.findByText('Erro de rede.')).toBeInTheDocument()
  })
})
