import { render, screen, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ForgotPasswordPage from './page'

// Phase 3 Wave 12 batch 2 (re)entregue 2026-06-19 — Forgot Password form (UI
// only). Mensagem enumeration-safe (não revela se a conta existe). noValidate.
// Port visual de devportal-react ForgotPasswordPage.
describe('ForgotPassword page', () => {
  it('renderiza o heading principal de recuperação', () => {
    render(<ForgotPasswordPage />)
    expect(
      screen.getByRole('heading', { level: 1, name: /recupera/i }),
    ).toBeInTheDocument()
  })

  it('tem campo de identificador/e-mail', () => {
    render(<ForgotPasswordPage />)
    expect(
      screen.getByLabelText(/identificador ou e-mail/i),
    ).toBeInTheDocument()
  })

  it('tem botão de submit "Enviar instruções"', () => {
    render(<ForgotPasswordPage />)
    expect(
      screen.getByRole('button', { name: /enviar instru/i }),
    ).toHaveAttribute('type', 'submit')
  })

  it('exibe disclaimer enumeration-safe (não revela existência da conta)', () => {
    render(<ForgotPasswordPage />)
    expect(
      screen.getByText(/sem revelar se a conta existe|se houver conta/i),
    ).toBeInTheDocument()
  })

  it('o form usa noValidate', () => {
    render(<ForgotPasswordPage />)
    const form = screen.getByRole('form', {
      name: /recupera/i,
    }) as HTMLFormElement
    expect(form.noValidate).toBe(true)
  })

  describe('submit', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('POST /api/auth/password-reset e mostra a mensagem genérica do backend', async () => {
      const fetchMock = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ message: 'Se o email ou usuario corresponder, enviaremos instrucoes.' }),
      }))
      vi.stubGlobal('fetch', fetchMock)
      render(<ForgotPasswordPage />)
      fireEvent.change(screen.getByLabelText(/identificador ou e-mail/i), {
        target: { value: 'alguem@dasa.com.br' },
      })
      fireEvent.submit(screen.getByRole('form', { name: /recupera/i }))
      expect(await screen.findByRole('status')).toHaveTextContent(/enviaremos instru/i)
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/password-reset',
        expect.objectContaining({ method: 'POST' }),
      )
    })
  })
})
