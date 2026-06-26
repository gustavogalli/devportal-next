import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock }) }))

import { AppEditForm } from './AppEditForm'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  refreshMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

function openForm() {
  return userEvent.click(screen.getByRole('button', { name: 'Editar' }))
}

describe('AppEditForm', () => {
  it('revela o form com os valores atuais ao clicar em Editar', async () => {
    render(<AppEditForm appPath="my-app" name="App Atual" callbackUrl="https://a.dasa.com.br/cb" />)
    expect(fetchMock).not.toHaveBeenCalled()
    await openForm()
    expect((screen.getByLabelText(/nome de exibição/i) as HTMLInputElement).value).toBe('App Atual')
    expect((screen.getByLabelText(/callback url/i) as HTMLInputElement).value).toBe(
      'https://a.dasa.com.br/cb',
    )
  })

  it('PUTa nome + callback e atualiza a página no sucesso', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'app-1' }) })
    render(<AppEditForm appPath="my-app" name="Antigo" callbackUrl="https://a.dasa.com.br/cb" />)
    await openForm()

    const nameInput = screen.getByLabelText(/nome de exibição/i)
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Novo-Nome')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/apps/my-app')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toEqual({
      name: 'Novo-Nome',
      callbackUrl: 'https://a.dasa.com.br/cb',
    })
    expect(await screen.findByText('App atualizado.')).toBeInTheDocument()
    expect(refreshMock).toHaveBeenCalled()
  })

  it('mostra a mensagem de erro do backend (ex.: 422 callback inválida)', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({ message: 'callback inválida', errors: { callbackUrl: 'use HTTPS' } }),
    })
    render(<AppEditForm appPath="my-app" name="Antigo" callbackUrl="https://a.dasa.com.br/cb" />)
    await openForm()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('callback inválida')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })

  it('codifica o app path na URL', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) })
    render(<AppEditForm appPath="a b/c" name="X" callbackUrl="https://a.dasa.com.br/cb" />)
    await openForm()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/portal/apps/a%20b%2Fc')
  })

  it('cancelar fecha o form sem PUT', async () => {
    render(<AppEditForm appPath="my-app" name="X" callbackUrl="https://a.dasa.com.br/cb" />)
    await openForm()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
