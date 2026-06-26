import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock }) }))

import { CredentialRevokeButton } from './CredentialRevokeButton'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  refreshMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('CredentialRevokeButton', () => {
  it('pede confirmação antes de revogar', async () => {
    render(<CredentialRevokeButton app="my-app" consumerKey="key-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Revogar' }))
    expect(screen.getByText('Confirmar revogação?')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('confirma → POSTa a revogação na rota certa e atualiza a página no sucesso', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ status: 'revoked' }) })
    render(<CredentialRevokeButton app="my-app" consumerKey="key-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Revogar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/apps/my-app/credentials/key-1/revoke')
    expect(init.method).toBe('POST')
    expect(refreshMock).toHaveBeenCalled()
  })

  it('codifica o app e a consumer key na URL', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) })
    render(<CredentialRevokeButton app="a b/c" consumerKey="k/e y" />)
    await userEvent.click(screen.getByRole('button', { name: 'Revogar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(fetchMock.mock.calls[0]![0]).toBe(
      '/api/portal/apps/a%20b%2Fc/credentials/k%2Fe%20y/revoke',
    )
  })

  it('cancelar volta ao botão inicial sem revogar', async () => {
    render(<CredentialRevokeButton app="my-app" consumerKey="key-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Revogar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('button', { name: 'Revogar' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('mostra a mensagem de erro do backend (ex.: 404 credencial não encontrada)', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ message: 'Credencial nao encontrada.' }),
    })
    render(<CredentialRevokeButton app="my-app" consumerKey="key-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Revogar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByText('Credencial nao encontrada.')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })

  it('mostra fallback quando o backend não envia mensagem de erro', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) })
    render(<CredentialRevokeButton app="my-app" consumerKey="key-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Revogar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByText('Não foi possível revogar a credencial.')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })
})
