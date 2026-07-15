import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { signOutMock } = vi.hoisted(() => ({ signOutMock: vi.fn() }))
vi.mock('next-auth/react', () => ({ signOut: signOutMock }))

import SignOutButton from './SignOutButton'

describe('SignOutButton', () => {
  beforeEach(() => {
    signOutMock.mockReset()
  })

  it('renderiza o botão "Sair"', () => {
    render(<SignOutButton />)
    expect(screen.getByRole('button', { name: /sair/i })).toBeInTheDocument()
  })

  it('ao clicar, chama signOut redirecionando para /signin', async () => {
    const user = userEvent.setup()
    render(<SignOutButton />)
    await user.click(screen.getByRole('button', { name: /sair/i }))
    expect(signOutMock).toHaveBeenCalledWith({ callbackUrl: '/signin' })
  })
})
