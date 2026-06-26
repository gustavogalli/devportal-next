import { render, screen, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SignUpPage from './page'

// Phase 3 Wave 12 batch 2 (re)entregue 2026-06-19 — Sign Up form (UI only).
// 5 campos (firstName/lastName/email/password/confirmPassword), noValidate.
// Port visual de devportal-react SignUpPage. Cadastro de parceiro com aprovação
// por domínio (comportamento legado preservado; ação plugada em wave posterior).
describe('SignUp page', () => {
  it('renderiza o heading principal', () => {
    render(<SignUpPage />)
    expect(
      screen.getByRole('heading', { level: 1, name: /criar conta|cadastro/i }),
    ).toBeInTheDocument()
  })

  it('tem os 5 campos do cadastro', () => {
    render(<SignUpPage />)
    expect(screen.getByLabelText(/^nome$/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/sobrenome/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/e-mail/i)).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText(/^senha$/i)).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText(/confirmar senha/i)).toHaveAttribute(
      'type',
      'password',
    )
  })

  it('os campos de senha usam autocomplete new-password', () => {
    render(<SignUpPage />)
    expect(screen.getByLabelText(/^senha$/i)).toHaveAttribute(
      'autocomplete',
      'new-password',
    )
    expect(screen.getByLabelText(/confirmar senha/i)).toHaveAttribute(
      'autocomplete',
      'new-password',
    )
  })

  it('tem botão de submit "Criar conta"', () => {
    render(<SignUpPage />)
    expect(
      screen.getByRole('button', { name: /criar conta/i }),
    ).toHaveAttribute('type', 'submit')
  })

  it('o form usa noValidate', () => {
    render(<SignUpPage />)
    const form = screen.getByRole('form', {
      name: /criar conta|cadastro/i,
    }) as HTMLFormElement
    expect(form.noValidate).toBe(true)
  })

  describe('submit', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('POST /api/auth/register e mostra confirmação no sucesso', async () => {
      const fetchMock = vi.fn(async () => ({ ok: true, status: 201, json: async () => ({ userId: 'u1' }) }))
      vi.stubGlobal('fetch', fetchMock)
      render(<SignUpPage />)
      fireEvent.change(screen.getByLabelText(/e-mail/i), { target: { value: 'novo@dasa.com.br' } })
      fireEvent.change(screen.getByLabelText(/^senha$/i), { target: { value: 'SenhaForte123!' } })
      fireEvent.change(screen.getByLabelText(/confirmar senha/i), { target: { value: 'SenhaForte123!' } })
      fireEvent.submit(screen.getByRole('form', { name: /criar conta|cadastro/i }))
      expect(
        await screen.findByRole('heading', { name: /cadastro recebido/i }),
      ).toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/register',
        expect.objectContaining({ method: 'POST' }),
      )
    })

    it('exibe a mensagem de erro do backend', async () => {
      const fetchMock = vi.fn(async () => ({ ok: false, status: 409, json: async () => ({ message: 'Email já cadastrado.' }) }))
      vi.stubGlobal('fetch', fetchMock)
      render(<SignUpPage />)
      fireEvent.change(screen.getByLabelText(/e-mail/i), { target: { value: 'dup@dasa.com.br' } })
      fireEvent.submit(screen.getByRole('form', { name: /criar conta|cadastro/i }))
      expect(await screen.findByRole('alert')).toHaveTextContent(/já cadastrado/i)
    })
  })
})
