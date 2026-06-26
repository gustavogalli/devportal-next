import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppDetailPage from './page'
import { bffJson, BffApiError } from '@/lib/bffClient'
import { notFound } from 'next/navigation'
import type { App, AppCredential } from '@/lib/appsService'

// Phase 3 Wave 12 batch 3 — App detail. Mantém BffApiError real (404 → notFound).
vi.mock('@/lib/bffClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/bffClient')>()
  return { ...actual, bffJson: vi.fn() }
})
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
  // A página renderiza client components (AppActions) que usam useRouter.
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

const mockBffJson = vi.mocked(bffJson)
const mockNotFound = vi.mocked(notFound)

function makeCredential(overrides: Partial<AppCredential> = {}): AppCredential {
  return {
    consumerKey: 'key-abc',
    consumerSecretAvailable: true,
    status: 'approved',
    issuedAt: '',
    expiresAt: null,
    apiProducts: ['resultados-product'],
    ...overrides,
  }
}

function makeApp(overrides: Partial<App> = {}): App {
  return {
    id: 'app-1',
    name: 'meu-app',
    status: 'approved',
    callbackUrl: 'https://app.dasa.com.br/cb',
    createdAt: '2026-06-10T00:00:00Z',
    lastModifiedAt: '2026-06-16T00:00:00Z',
    credentials: [makeCredential()],
    ...overrides,
  }
}
const params = (app: string) => Promise.resolve({ app })

describe('App detail page (/apps/[app])', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
    mockNotFound.mockClear()
  })

  it('identificador inválido → notFound sem chamar o BFF', async () => {
    await expect(
      AppDetailPage({ params: params('inv alid!!') }),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
    expect(mockBffJson).not.toHaveBeenCalled()
  })

  it('não autenticado (BFF null) → CTA de login', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await AppDetailPage({ params: params('meu-app') }))
    expect(screen.getByRole('link', { name: /entrar/i })).toHaveAttribute(
      'href',
      '/signin',
    )
  })

  it('BFF 404 → notFound', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('nope', 404, null))
    await expect(
      AppDetailPage({ params: params('meu-app') }),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalled()
  })

  it('BFF 502 → estado de erro (não notFound)', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('boom', 502, null))
    render(await AppDetailPage({ params: params('meu-app') }))
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
    expect(mockNotFound).not.toHaveBeenCalled()
  })

  it('chama o BFF com o app encodado + allowUnauthenticated', async () => {
    mockBffJson.mockResolvedValue(makeApp())
    await AppDetailPage({ params: params('meu-app') })
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/apps/meu-app',
      expect.objectContaining({ allowUnauthenticated: true }),
    )
  })

  it('app OK → nome, status, callback e credencial', async () => {
    mockBffJson.mockResolvedValue(makeApp())
    render(await AppDetailPage({ params: params('meu-app') }))
    expect(
      screen.getByRole('heading', { level: 1, name: 'meu-app' }),
    ).toBeInTheDocument()
    expect(screen.getByText('https://app.dasa.com.br/cb')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'key-abc' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /voltar para apps/i }),
    ).toHaveAttribute('href', '/apps')
  })

  it('CRED-STATUS-CASE: status "REVOKED" (uppercase) → "Revogada" e SEM botão Revogar', async () => {
    mockBffJson.mockResolvedValue(
      makeApp({ credentials: [makeCredential({ status: 'REVOKED' })] }),
    )
    render(await AppDetailPage({ params: params('meu-app') }))
    expect(screen.getByText('Revogada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /revogar/i })).toBeNull()
  })

  it('CRED-STATUS-CASE: credencial ativa → botão Revogar ativo', async () => {
    mockBffJson.mockResolvedValue(
      makeApp({ credentials: [makeCredential({ status: 'approved' })] }),
    )
    render(await AppDetailPage({ params: params('meu-app') }))
    expect(screen.getByRole('button', { name: 'Revogar' })).not.toBeDisabled()
  })

  it('sem credenciais → estado vazio de credenciais', async () => {
    mockBffJson.mockResolvedValue(makeApp({ credentials: [] }))
    render(await AppDetailPage({ params: params('meu-app') }))
    expect(screen.getByText(/sem credenciais/i)).toBeInTheDocument()
  })

  it('credenciais sem consumerKey renderizam ambas (fallback de key por índice, sem colisão)', async () => {
    mockBffJson.mockResolvedValue(
      makeApp({
        credentials: [
          makeCredential({ consumerKey: '', status: 'REVOKED' }),
          makeCredential({ consumerKey: '', status: 'REVOKED' }),
        ],
      }),
    )
    render(await AppDetailPage({ params: params('meu-app') }))
    expect(
      screen.getAllByRole('heading', { level: 2, name: /sem consumer key/i }),
    ).toHaveLength(2)
  })
})
