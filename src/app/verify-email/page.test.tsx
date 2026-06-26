import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import VerifyEmailPage from './page'

describe('VerifyEmailPage (/verify-email)', () => {
  it('sem token → estado inválido (não dispara verificação)', async () => {
    render(await VerifyEmailPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByRole('heading', { name: 'Verificação de e-mail' })).toBeInTheDocument()
    expect(screen.getByText('Link de verificação inválido.')).toBeInTheDocument()
  })
})
