import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Login — Autenticação (handoff Figma 2026-06-20).
// Mocks: next-auth/react (signIn) + next/navigation (useRouter).

const { signInMock, pushMock, refreshMock } = vi.hoisted(() => ({
  signInMock: vi.fn(),
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
}))

vi.mock('next-auth/react', () => ({ signIn: signInMock }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}))

import SignInPage from './page'

describe('SignIn page (handoff)', () => {
  beforeEach(() => {
    signInMock.mockReset()
    pushMock.mockReset()
    refreshMock.mockReset()
  })

  it('renderiza o hero "Acesse seus produtos de saúde" (h1)', () => {
    render(<SignInPage />)
    expect(
      screen.getByRole('heading', { level: 1, name: /acesse seus produtos de saúde/i }),
    ).toBeInTheDocument()
  })

  it('renderiza o painel "Acessar conta" (h2)', () => {
    render(<SignInPage />)
    expect(
      screen.getByRole('heading', { level: 2, name: /acessar conta/i }),
    ).toBeInTheDocument()
  })

  it('tem campo "E-mail corporativo" com autocomplete username', () => {
    render(<SignInPage />)
    const input = screen.getByLabelText('E-mail corporativo')
    expect(input).toHaveAttribute('autocomplete', 'username')
    expect(input).toHaveAttribute('type', 'email')
  })

  it('tem campo "Senha" tipo password', () => {
    render(<SignInPage />)
    expect(screen.getByLabelText('Senha')).toHaveAttribute('type', 'password')
  })

  it('o eye toggle alterna o type da senha entre password e text', async () => {
    const user = userEvent.setup()
    render(<SignInPage />)
    const senha = screen.getByLabelText('Senha')
    expect(senha).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: /mostrar senha/i }))
    expect(senha).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: /ocultar senha/i }))
    expect(senha).toHaveAttribute('type', 'password')
  })

  it('botão "Acessar" começa desabilitado e habilita só com e-mail válido + senha', async () => {
    const user = userEvent.setup()
    render(<SignInPage />)
    const submit = screen.getByRole('button', { name: /^acessar$/i })
    expect(submit).toBeDisabled()

    await user.type(screen.getByLabelText('E-mail corporativo'), 'invalido')
    await user.type(screen.getByLabelText('Senha'), 'senha123')
    expect(submit).toBeDisabled() // e-mail inválido

    await user.clear(screen.getByLabelText('E-mail corporativo'))
    await user.type(screen.getByLabelText('E-mail corporativo'), 'alice@dasa.com.br')
    expect(submit).toBeEnabled()
  })

  it('links: "Esqueci senha" → /forgot-password e "Criar conta" → /signup', () => {
    render(<SignInPage />)
    expect(screen.getByRole('link', { name: /esqueci senha/i })).toHaveAttribute(
      'href',
      '/forgot-password',
    )
    expect(screen.getByRole('link', { name: /criar conta/i })).toHaveAttribute(
      'href',
      '/signup',
    )
  })

  it('Termos de Uso e Política de Privacidade abrem em nova aba', () => {
    render(<SignInPage />)
    const termos = screen.getByRole('link', { name: /termos de uso/i })
    expect(termos).toHaveAttribute('target', '_blank')
    expect(termos).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('o form usa noValidate', () => {
    render(<SignInPage />)
    const form = screen.getByRole('form', { name: /acessar conta/i }) as HTMLFormElement
    expect(form.noValidate).toBe(true)
  })

  it('redireciona para /dashboard após login bem-sucedido E invalida o Router Cache (router.refresh)', async () => {
    const user = userEvent.setup()
    signInMock.mockResolvedValueOnce({ error: null, ok: true })
    render(<SignInPage />)

    await user.type(screen.getByLabelText('E-mail corporativo'), 'alice@dasa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'senha123')
    await user.click(screen.getByRole('button', { name: /^acessar$/i }))

    expect(signInMock).toHaveBeenCalledWith('credentials', {
      email: 'alice@dasa.com.br',
      password: 'senha123',
      redirect: false,
    })
    expect(pushMock).toHaveBeenCalledWith('/dashboard')
    // Sem o refresh, o Router Cache (prefetch deslogado) servia o shell sem
    // sessão → o usuário precisava logar 2x. O refresh re-busca os Server
    // Components já com o cookie de sessão novo.
    expect(refreshMock).toHaveBeenCalled()
  })

  it('exibe banner de erro quando credenciais inválidas (sem redirect)', async () => {
    const user = userEvent.setup()
    signInMock.mockResolvedValueOnce({ error: 'CredentialsSignin', ok: false })
    render(<SignInPage />)

    await user.type(screen.getByLabelText('E-mail corporativo'), 'wrong@dasa.com.br')
    await user.type(screen.getByLabelText('Senha'), 'errada')
    await user.click(screen.getByRole('button', { name: /^acessar$/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/credenciais inválidas/i)
    expect(pushMock).not.toHaveBeenCalled()
  })
})
