import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock }) }))

const { postJsonMock } = vi.hoisted(() => ({ postJsonMock: vi.fn() }))
vi.mock('@/lib/portalMutation', () => ({ postJson: postJsonMock }))

import { AppCreateForm } from './AppCreateForm'

const products = [
  { id: 'api-exames', label: 'Exames' },
  { id: 'api-laudos', label: 'Laudos' },
]

beforeEach(() => {
  postJsonMock.mockReset()
  refreshMock.mockReset()
})
afterEach(() => vi.unstubAllGlobals())

describe('AppCreateForm', () => {
  it('exibe o botão "Novo app" e não o formulário inicialmente', () => {
    render(<AppCreateForm availableProducts={products} />)
    expect(screen.getByRole('button', { name: 'Novo app' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/nome/i)).not.toBeInTheDocument()
  })

  it('abre o formulário ao clicar em "Novo app"', async () => {
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    expect(screen.getByLabelText(/nome da aplicação/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/callback url/i)).toBeInTheDocument()
    expect(screen.getByRole('group')).toBeInTheDocument()
    expect(screen.getByLabelText('Exames')).toBeInTheDocument()
    expect(screen.getByLabelText('Laudos')).toBeInTheDocument()
  })

  it('cancelar fecha o formulário sem chamar postJson', async () => {
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('button', { name: 'Novo app' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/nome da aplicação/i)).not.toBeInTheDocument()
    expect(postJsonMock).not.toHaveBeenCalled()
  })

  it('validação client: sem nome não envia', async () => {
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    await userEvent.click(screen.getByLabelText('Exames'))
    await userEvent.click(screen.getByRole('button', { name: 'Criar app' }))
    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/nome/i)
    expect(postJsonMock).not.toHaveBeenCalled()
  })

  it('validação client: sem produto marcado não envia', async () => {
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    await userEvent.type(screen.getByLabelText(/nome da aplicação/i), 'Meu App')
    await userEvent.click(screen.getByRole('button', { name: 'Criar app' }))
    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/produto/i)
    expect(postJsonMock).not.toHaveBeenCalled()
  })

  it('submit com sucesso (201): chama postJson, mostra mensagem e router.refresh()', async () => {
    postJsonMock.mockResolvedValueOnce({ ok: true, status: 201, data: { name: 'meu-app' } })
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))

    await userEvent.type(screen.getByLabelText(/nome da aplicação/i), 'Meu App')
    await userEvent.type(screen.getByLabelText(/callback url/i), 'https://app.exemplo.com.br/cb')
    await userEvent.click(screen.getByLabelText('Exames'))

    await userEvent.click(screen.getByRole('button', { name: 'Criar app' }))

    expect(postJsonMock).toHaveBeenCalledWith('/api/portal/apps', {
      name: 'Meu App',
      callbackUrl: 'https://app.exemplo.com.br/cb',
      apiProducts: ['api-exames'],
    })
    expect(await screen.findByText(/app criado/i)).toBeInTheDocument()
    expect(refreshMock).toHaveBeenCalled()
    // Formulário fechado após sucesso
    expect(screen.queryByLabelText(/nome da aplicação/i)).not.toBeInTheDocument()
  })

  it('erro 409: mostra a mensagem do backend sem chamar refresh', async () => {
    postJsonMock.mockResolvedValueOnce({
      ok: false,
      status: 409,
      data: { message: 'Já existe um app com esse nome.' },
    })
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    await userEvent.type(screen.getByLabelText(/nome da aplicação/i), 'App Duplicado')
    await userEvent.click(screen.getByLabelText('Laudos'))
    await userEvent.click(screen.getByRole('button', { name: 'Criar app' }))

    expect(await screen.findByText('Já existe um app com esse nome.')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })

  it('erro 422: mostra a mensagem de validação do backend', async () => {
    postJsonMock.mockResolvedValueOnce({
      ok: false,
      status: 422,
      data: { message: 'Selecione ao menos um produto.', errors: { apiProducts: 'required' } },
    })
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    await userEvent.type(screen.getByLabelText(/nome da aplicação/i), 'App Teste')
    await userEvent.click(screen.getByLabelText('Exames'))
    await userEvent.click(screen.getByRole('button', { name: 'Criar app' }))

    expect(await screen.findByText('Selecione ao menos um produto.')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })

  it('erro de rede: mostra "Erro de rede."', async () => {
    postJsonMock.mockRejectedValueOnce(new Error('network fail'))
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    await userEvent.type(screen.getByLabelText(/nome da aplicação/i), 'App Rede')
    await userEvent.click(screen.getByLabelText('Exames'))
    await userEvent.click(screen.getByRole('button', { name: 'Criar app' }))

    expect(await screen.findByText('Erro de rede.')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })

  it('sem produtos disponíveis: botão abre o form e mostra aviso, submit bloqueado', async () => {
    render(<AppCreateForm availableProducts={[]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    expect(screen.getByText(/nenhum produto/i)).toBeInTheDocument()
    // Botão de submit bloqueado
    expect(screen.getByRole('button', { name: 'Criar app' })).toBeDisabled()
    expect(postJsonMock).not.toHaveBeenCalled()
  })

  it('múltiplos produtos: envia todos os marcados', async () => {
    postJsonMock.mockResolvedValueOnce({ ok: true, status: 201, data: { name: 'meu-app' } })
    render(<AppCreateForm availableProducts={products} />)
    await userEvent.click(screen.getByRole('button', { name: 'Novo app' }))
    await userEvent.type(screen.getByLabelText(/nome da aplicação/i), 'Meu App Multi')
    await userEvent.click(screen.getByLabelText('Exames'))
    await userEvent.click(screen.getByLabelText('Laudos'))
    await userEvent.click(screen.getByRole('button', { name: 'Criar app' }))

    expect(postJsonMock).toHaveBeenCalledWith('/api/portal/apps', {
      name: 'Meu App Multi',
      callbackUrl: '',
      apiProducts: ['api-exames', 'api-laudos'],
    })
  })
})
