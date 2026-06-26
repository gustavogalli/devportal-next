import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: refreshMock }) }))

import { AccountSettingsForm } from './AccountSettingsForm'
import type { AccountApprovalSettings } from '@/lib/adminSettingsStore'

const fetchMock = vi.fn()

function initial(o: Partial<AccountApprovalSettings> = {}): AccountApprovalSettings {
  return { registrationMode: 'admin_only', verifyMail: true, notifyRegisterAdminCreated: true, ...o }
}

beforeEach(() => {
  fetchMock.mockReset()
  refreshMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('AccountSettingsForm', () => {
  it('pré-preenche com os valores atuais', () => {
    render(<AccountSettingsForm initial={initial({ registrationMode: 'visitors_admin_approval' })} />)
    expect(screen.getByLabelText('Modo de cadastro de contas')).toHaveValue('visitors_admin_approval')
    expect(screen.getByLabelText(/Verificar e-mail/)).toBeChecked()
  })

  it('POSTa em /admin/modules envelopado em accountSettings + mostra sucesso + refresh', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ message: '' }) })
    render(<AccountSettingsForm initial={initial()} />)

    await userEvent.selectOptions(screen.getByLabelText('Modo de cadastro de contas'), 'visitors_admin_approval')
    await userEvent.click(screen.getByLabelText(/Verificar e-mail/)) // true → false
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }))

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/admin/modules')
    expect(JSON.parse(init.body)).toEqual({
      accountSettings: {
        registrationMode: 'visitors_admin_approval',
        verifyMail: false,
        notifyRegisterAdminCreated: true,
      },
    })
    expect(await screen.findByText('Configurações salvas.')).toBeInTheDocument()
    expect(refreshMock).toHaveBeenCalled()
  })

  it('mostra a mensagem do backend quando rejeita (422) e não dá refresh', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ message: 'Account-settings inválidos.' }) })
    render(<AccountSettingsForm initial={initial()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }))
    expect(await screen.findByText('Account-settings inválidos.')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
    // O loading é resetado mesmo no erro — o botão volta a permitir retry.
    expect(screen.getByRole('button', { name: 'Salvar configurações' })).not.toBeDisabled()
  })
})
