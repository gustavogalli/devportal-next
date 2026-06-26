import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from './page'
import { bffJson } from '@/lib/bffClient'
import type { App } from '@/lib/appsService'
import type { WorkspaceResponse } from '@/lib/workspaceService'

// Phase 3 Wave 12 batch 3 — Dashboard. Async server component → bffJson(workspace).
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
const mockBffJson = vi.mocked(bffJson)

function makeApp(overrides: Partial<App> = {}): App {
  return {
    id: 'app-1',
    name: 'meu-app',
    status: 'approved',
    callbackUrl: 'https://app.dasa.com.br/cb',
    createdAt: '2026-06-10T00:00:00Z',
    lastModifiedAt: '2026-06-16T00:00:00Z',
    credentials: [],
    ...overrides,
  }
}

function makeWorkspace(
  overrides: Partial<WorkspaceResponse> = {},
): WorkspaceResponse {
  return {
    catalogCount: 3,
    appCount: 2,
    latestApp: makeApp(),
    partnerAccess: {
      enabled: true,
      approvalEnabled: true,
      emailNotificationsReady: false,
      fallbackMode: 'deny',
      bypass: false,
      domain: 'parceiro.com.br',
      partnerLabel: 'Parceiro',
      group: 'Grupo Resultados',
      matchedRules: [],
      allowedProducts: [],
      allowedApiSlugs: [],
      message: '',
    },
    ...overrides,
  }
}

describe('Dashboard page (/dashboard)', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('não autenticado (BFF null) → CTA de login', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await DashboardPage())
    expect(screen.getByRole('link', { name: /entrar/i })).toHaveAttribute(
      'href',
      '/signin',
    )
  })

  it('chama o BFF com allowUnauthenticated', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await DashboardPage())
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/workspace',
      expect.objectContaining({ allowUnauthenticated: true }),
    )
  })

  it('BFF falha → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('boom'))
    render(await DashboardPage())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('renderiza as contagens do workspace', async () => {
    mockBffJson.mockResolvedValue(makeWorkspace({ catalogCount: 7, appCount: 4 }))
    render(await DashboardPage())
    expect(
      screen.getByRole('heading', { level: 2, name: '7' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: '4' }),
    ).toBeInTheDocument()
  })

  it('APPCOUNT-0: appCount=0 renderiza "0" (não some)', async () => {
    mockBffJson.mockResolvedValue(
      makeWorkspace({ appCount: 0, latestApp: null }),
    )
    render(await DashboardPage())
    expect(
      screen.getByRole('heading', { level: 2, name: '0' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/nenhum app ainda/i)).toBeInTheDocument()
  })

  it('latestApp presente → mostra nome + link de detalhe', async () => {
    mockBffJson.mockResolvedValue(
      makeWorkspace({ latestApp: makeApp({ name: 'pagamentos-app' }) }),
    )
    render(await DashboardPage())
    expect(
      screen.getByRole('heading', { level: 2, name: 'pagamentos-app' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /abrir detalhe/i }),
    ).toHaveAttribute('href', '/apps/pagamentos-app')
  })

  it('encoda o identificador do latestApp no href de detalhe', async () => {
    mockBffJson.mockResolvedValue(
      makeWorkspace({ latestApp: makeApp({ name: 'app com espaço' }) }),
    )
    render(await DashboardPage())
    expect(
      screen.getByRole('link', { name: /abrir detalhe/i }),
    ).toHaveAttribute('href', '/apps/app%20com%20espa%C3%A7o')
  })

  it('PARTNER-ACCESS tri-state: enabled=true → "ativa"', async () => {
    mockBffJson.mockResolvedValue(makeWorkspace())
    render(await DashboardPage())
    expect(screen.getByText(/controle de acesso: ativa/i)).toBeInTheDocument()
  })

  it('PARTNER-ACCESS tri-state: enabled=false → "desativada"', async () => {
    const ws = makeWorkspace()
    ws.partnerAccess.enabled = false
    mockBffJson.mockResolvedValue(ws)
    render(await DashboardPage())
    expect(
      screen.getByText(/controle de acesso: desativada/i),
    ).toBeInTheDocument()
  })

  it('PARTNER-ACCESS tri-state: enabled undefined → "desconhecida"', async () => {
    const ws = makeWorkspace()
    // Simula contrato degradado/drift do BFF (campo ausente).
    delete (ws.partnerAccess as { enabled?: boolean }).enabled
    mockBffJson.mockResolvedValue(ws)
    render(await DashboardPage())
    expect(
      screen.getByText(/controle de acesso: desconhecida/i),
    ).toBeInTheDocument()
  })
})
