import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ResetPasswordPage from './page'

describe('ResetPasswordPage (/reset-password)', () => {
  it('sem token → estado inválido', async () => {
    render(await ResetPasswordPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByRole('heading', { name: 'Redefinir senha' })).toBeInTheDocument()
    expect(screen.getByText('Link de redefinição inválido.')).toBeInTheDocument()
  })

  it('com token → mostra o form de nova senha', async () => {
    render(await ResetPasswordPage({ searchParams: Promise.resolve({ token: 'tok' }) }))
    expect(screen.getByLabelText('Nova senha')).toBeInTheDocument()
    expect(screen.getByLabelText('Confirmar senha')).toBeInTheDocument()
  })
})
