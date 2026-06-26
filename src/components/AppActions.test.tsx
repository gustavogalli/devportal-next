import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { pushMock, refreshMock } = vi.hoisted(() => ({ pushMock: vi.fn(), refreshMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: refreshMock }) }))

import { AppDeleteButton, CredentialCreateButton } from './AppActions'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  pushMock.mockReset()
  refreshMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('CredentialCreateButton', () => {
  it('POSTa a criação (sem body de produtos) e atualiza a página no sucesso', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'app-1' }) })
    render(<CredentialCreateButton appPath="my-app" />)
    await userEvent.click(screen.getByRole('button', { name: /gerar nova credencial/i }))
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/portal/apps/my-app/credentials')
    expect(await screen.findByText('Credencial gerada.')).toBeInTheDocument()
    expect(refreshMock).toHaveBeenCalled()
  })

  it('mostra a mensagem de erro do backend (ex.: 422 sem produtos a herdar)', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ message: 'app sem produtos' }) })
    render(<CredentialCreateButton appPath="my-app" />)
    await userEvent.click(screen.getByRole('button', { name: /gerar nova credencial/i }))
    expect(await screen.findByText('app sem produtos')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })

  it('codifica o app path na URL', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({}) })
    render(<CredentialCreateButton appPath="a b/c" />)
    await userEvent.click(screen.getByRole('button', { name: /gerar nova credencial/i }))
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/portal/apps/a%20b%2Fc/credentials')
  })
})

describe('AppDeleteButton', () => {
  it('pede confirmação antes de excluir', async () => {
    render(<AppDeleteButton appPath="my-app" />)
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    expect(screen.getByText('Confirmar exclusão?')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('confirma → DELETE e navega para /apps', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ deleted: true }) })
    render(<AppDeleteButton appPath="my-app" />)
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/apps/my-app')
    expect(init.method).toBe('DELETE')
    expect(pushMock).toHaveBeenCalledWith('/apps')
  })

  it('cancelar volta ao botão inicial sem excluir', async () => {
    render(<AppDeleteButton appPath="my-app" />)
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('erro do backend mantém na tela com mensagem', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({ message: 'upstream' }) })
    render(<AppDeleteButton appPath="my-app" />)
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByText('upstream')).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })
})
