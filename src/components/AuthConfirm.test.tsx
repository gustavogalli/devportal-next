import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ResetPasswordForm, VerifyEmailClient } from './AuthConfirm'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('VerifyEmailClient', () => {
  it('sem token → estado inválido sem chamar o backend', () => {
    render(<VerifyEmailClient token="" />)
    expect(screen.getByText('Link de verificação inválido.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('com token → verifica e mostra sucesso', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ verified: true }) })
    render(<VerifyEmailClient token="abc" />)
    expect(await screen.findByText(/E-mail verificado com sucesso/)).toBeInTheDocument()
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/auth/verify-email')
  })

  it('token inválido (400) → mensagem de erro do backend', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ message: 'Link inválido ou expirado.' }) })
    render(<VerifyEmailClient token="abc" />)
    expect(await screen.findByText('Link inválido ou expirado.')).toBeInTheDocument()
  })
})

describe('ResetPasswordForm', () => {
  it('sem token → estado inválido', () => {
    render(<ResetPasswordForm token="" />)
    expect(screen.getByText('Link de redefinição inválido.')).toBeInTheDocument()
  })

  it('submete token + senha quando válidos e mostra sucesso', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ reset: true }) })
    render(<ResetPasswordForm token="tok" />)
    await userEvent.type(screen.getByLabelText('Nova senha'), 'senhaForte1')
    await userEvent.type(screen.getByLabelText('Confirmar senha'), 'senhaForte1')
    await userEvent.click(screen.getByRole('button', { name: 'Redefinir senha' }))
    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/auth/reset-password')
    expect(JSON.parse(init.body)).toEqual({ token: 'tok', password: 'senhaForte1' })
    expect(await screen.findByText(/Senha redefinida com sucesso/)).toBeInTheDocument()
  })

  it('botão desabilitado quando senhas não conferem', async () => {
    render(<ResetPasswordForm token="tok" />)
    await userEvent.type(screen.getByLabelText('Nova senha'), 'senhaForte1')
    await userEvent.type(screen.getByLabelText('Confirmar senha'), 'outraSenha9')
    expect(screen.getByRole('button', { name: 'Redefinir senha' })).toBeDisabled()
    expect(screen.getByText('As senhas não conferem.')).toBeInTheDocument()
  })

  it('mostra o 503 gated do backend', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ message: 'Operação temporariamente indisponível.' }) })
    render(<ResetPasswordForm token="tok" />)
    await userEvent.type(screen.getByLabelText('Nova senha'), 'senhaForte1')
    await userEvent.type(screen.getByLabelText('Confirmar senha'), 'senhaForte1')
    await userEvent.click(screen.getByRole('button', { name: 'Redefinir senha' }))
    expect(await screen.findByText('Operação temporariamente indisponível.')).toBeInTheDocument()
  })
})
