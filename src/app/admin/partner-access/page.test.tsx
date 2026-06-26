import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminPartnerAccessContent } from './page'
import { bffJson } from '@/lib/bffClient'
import type { AdminPartnerAccessResponse } from '@/lib/adminService'
import { defaultPartnerAccessConfig } from '@/lib/partnerAccess'

// Phase 3 Wave 12 batch 4 — Admin partner-access (/admin/partner-access).
// Mostra a matriz domínio/grupo + nota de que pendingApprovals depende de
// endpoint Drupal custom (read-only nesta wave).
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
// O conteúdo agora embute o client component PartnerAccessEditor, que chama
// useRouter — sem o router montado, o render quebra. Mock mínimo.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
const mockBffJson = vi.mocked(bffJson)

function makeResp(
  o: Partial<AdminPartnerAccessResponse> = {},
): AdminPartnerAccessResponse {
  return {
    config: defaultPartnerAccessConfig(),
    pendingApprovals: [],
    pendingApprovalsNote: 'Sem aprovações pendentes.',
    ...o,
  }
}

describe('Admin partner-access (/admin/partner-access) content', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('chama o BFF do partner-access admin', async () => {
    mockBffJson.mockResolvedValue(makeResp())
    render(await AdminPartnerAccessContent())
    expect(mockBffJson).toHaveBeenCalledWith('/api/portal/admin/partner-access')
  })

  it('BFF falha → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('boom'))
    render(await AdminPartnerAccessContent())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('mostra o modo de fallback do controle de acesso', async () => {
    mockBffJson.mockResolvedValue(makeResp())
    render(await AdminPartnerAccessContent())
    // default: access.fallbackMode === 'deny'. Asserta o <dd> que segue o
    // termo "Modo de fallback" (a palavra também aparece na explicação do
    // empty-state, por isso a asserção é escopada).
    const dt = screen.getByText('Modo de fallback')
    expect(dt.nextElementSibling?.textContent).toBe('deny')
  })

  it('exibe a nota de pendingApprovals', async () => {
    mockBffJson.mockResolvedValue(makeResp({ pendingApprovalsNote: 'Sem aprovações pendentes.' }))
    render(await AdminPartnerAccessContent())
    expect(screen.getByText(/sem aprovações pendentes/i)).toBeInTheDocument()
  })

  it('sem domínios configurados → empty-state', async () => {
    mockBffJson.mockResolvedValue(
      makeResp({ config: { ...defaultPartnerAccessConfig(), domains: {} } }),
    )
    render(await AdminPartnerAccessContent())
    expect(screen.getByText(/nenhum dom[íi]nio/i)).toBeInTheDocument()
  })

  it('com domínios configurados → lista os domínios', async () => {
    const base = defaultPartnerAccessConfig()
    mockBffJson.mockResolvedValue(
      makeResp({ config: { ...base, domains: base.examples } }),
    )
    render(await AdminPartnerAccessContent())
    expect(screen.getByText('fulano.com.br')).toBeInTheDocument()
  })
})
