import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminConfigContent } from './page'
import { bffJson } from '@/lib/bffClient'

vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
// O conteúdo agora embute o client component AccountSettingsForm, que chama
// useRouter — sem o router montado, o render quebra. Mock mínimo.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
const mockBffJson = vi.mocked(bffJson)

// Usar as variantes `Once`: cada render faz exatamente 1 chamada ao BFF, e uma
// implementação resolvida persistente + mockReset entre testes dispara uma
// rejeição fantasma no vitest 4 no teste de erro seguinte.
function payload(o: Record<string, unknown> = {}) {
  return {
    message: '',
    activeLoginMode: 'drupal_email',
    accountSettings: {
      registrationMode: 'visitors_admin_approval',
      verifyMail: true,
      notifyRegisterAdminCreated: false,
    },
    ...o,
  }
}

describe('Admin config (/admin/config) content', () => {
  beforeEach(() => mockBffJson.mockReset())

  it('consome o BFF de modules (account-settings)', async () => {
    mockBffJson.mockResolvedValueOnce(payload())
    render(await AdminConfigContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/modules')
  })

  it('renderiza o modo de cadastro com label amigável + flags', async () => {
    mockBffJson.mockResolvedValueOnce(payload())
    render(await AdminConfigContent())
    expect(screen.getByText('Cadastro com aprovação de administrador')).toBeInTheDocument()
    expect(screen.getByText('Sim')).toBeInTheDocument() // verifyMail
    expect(screen.getByText('Não')).toBeInTheDocument() // notify
    expect(screen.getByText('drupal_email')).toBeInTheDocument()
  })

  it('cai para o valor cru quando o modo é desconhecido', async () => {
    mockBffJson.mockResolvedValueOnce(
      payload({
        accountSettings: { registrationMode: 'modo_novo', verifyMail: false, notifyRegisterAdminCreated: true },
      }),
    )
    render(await AdminConfigContent())
    expect(screen.getByText('modo_novo')).toBeInTheDocument()
  })

  it('mostra painel de erro quando o BFF falha', async () => {
    mockBffJson.mockRejectedValueOnce(new Error('500'))
    render(await AdminConfigContent())
    expect(screen.getByText('Configurações indisponíveis')).toBeInTheDocument()
  })
})
