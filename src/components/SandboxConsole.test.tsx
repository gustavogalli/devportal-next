import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SandboxConsole } from './SandboxConsole'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

function specResponse(operations: unknown[]) {
  return { ok: true, status: 200, json: async () => ({ operations }) }
}

async function openConsole() {
  await userEvent.click(screen.getByRole('button', { name: /abrir sandbox/i }))
}

describe('SandboxConsole', () => {
  it('mostra o botão Abrir sandbox e não carrega a spec antes de abrir', () => {
    render(<SandboxConsole catalogId="42" />)
    expect(screen.getByRole('button', { name: /abrir sandbox/i })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ao abrir, carrega as operações da spec (GET catalog/{id}) e popula o seletor', async () => {
    fetchMock.mockResolvedValueOnce(
      specResponse([
        { method: 'GET', path: '/pets', summary: 'Lista pets' },
        { method: 'POST', path: '/pets/{id}', summary: 'Cria pet' },
      ]),
    )
    render(<SandboxConsole catalogId="42" />)
    await openConsole()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/portal/catalog/42',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
    expect(await screen.findByRole('option', { name: /GET \/pets/i })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /POST \/pets\/\{id\}/i })).toBeInTheDocument()
  })

  it('selecionar uma operação preenche método/path e gera o input do path param', async () => {
    fetchMock.mockResolvedValueOnce(
      specResponse([{ method: 'POST', path: '/pets/{id}', summary: 'Cria pet' }]),
    )
    render(<SandboxConsole catalogId="42" />)
    await openConsole()
    await screen.findByRole('option', { name: /POST \/pets\/\{id\}/i })
    await userEvent.selectOptions(screen.getByLabelText('Operação'), '0')

    expect((screen.getByLabelText('Método') as HTMLSelectElement).value).toBe('POST')
    expect((screen.getByLabelText('Path') as HTMLInputElement).value).toBe('/pets/{id}')
    expect(screen.getByLabelText('id')).toBeInTheDocument()
  })

  it('envia a requisição com o shape certo e exibe status + body da resposta', async () => {
    fetchMock
      .mockResolvedValueOnce(specResponse([{ method: 'GET', path: '/pets', summary: '' }]))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 200,
          reasonPhrase: 'OK',
          headers: { 'content-type': 'application/json' },
          body: '{"ok":true}',
          destination: { url: 'https://api.example/pets' },
        }),
      })
    render(<SandboxConsole catalogId="42" />)
    await openConsole()
    await screen.findByRole('option', { name: /GET \/pets/i })
    await userEvent.selectOptions(screen.getByLabelText('Operação'), '0')
    await userEvent.click(screen.getByRole('button', { name: /enviar requisição/i }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const secondCall = fetchMock.mock.calls[1]
    expect(secondCall).toBeDefined()
    const [url, init] = secondCall as [string, RequestInit]
    expect(url).toBe('/api/portal/catalog/42/sandbox')
    expect(init.method).toBe('POST')
    const sent = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(sent).toMatchObject({ method: 'GET', path: '/pets' })

    expect(await screen.findByText(/200 OK/)).toBeInTheDocument()
    expect(screen.getByText(/"ok":true/)).toBeInTheDocument()
    expect(screen.getByText(/api\.example\/pets/)).toBeInTheDocument()
  })

  it('mostra erro quando a spec não carrega (GET !ok)', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
    render(<SandboxConsole catalogId="42" />)
    await openConsole()
    expect(
      await screen.findByText(/não foi possível carregar as operações/i),
    ).toBeInTheDocument()
  })

  it('mostra a mensagem de erro do backend quando o envio falha', async () => {
    fetchMock
      .mockResolvedValueOnce(specResponse([{ method: 'GET', path: '/pets', summary: '' }]))
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ message: 'Operação não existe na spec' }),
      })
    render(<SandboxConsole catalogId="42" />)
    await openConsole()
    await screen.findByRole('option', { name: /GET \/pets/i })
    await userEvent.selectOptions(screen.getByLabelText('Operação'), '0')
    await userEvent.click(screen.getByRole('button', { name: /enviar requisição/i }))

    expect(await screen.findByText(/operação não existe na spec/i)).toBeInTheDocument()
  })
})
