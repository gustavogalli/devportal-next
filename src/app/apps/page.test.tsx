import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppsPage from './page'
import { bffJson, BffApiError } from '@/lib/bffClient'
import type { App, AppsResponse } from '@/lib/appsService'

// AppCreateForm é um client component que usa useRouter — precisa de mock aqui
// pois a página server component renderiza o form diretamente.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

// Phase 3 Wave 12 batch 3 — Apps list. Mantém BffApiError real (404 precedence).
// F1.1: bffJson mockado para ambas as chamadas (apps + products).
vi.mock('@/lib/bffClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/bffClient')>()
  return { ...actual, bffJson: vi.fn() }
})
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
const makeResponse = (items: App[]): AppsResponse => ({ items })

// Valor padrão de produtos para os testes da página: lista vazia (graceful).
// O comportamento de seleção de produtos é coberto em AppCreateForm.test.tsx.
const noProducts = { items: [], accessPolicy: { enabled: false, domains: [] } }

describe('Apps page (/apps)', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('não autenticado (BFF null) → CTA de login', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await AppsPage())
    expect(screen.getByRole('link', { name: /entrar/i })).toHaveAttribute(
      'href',
      '/signin',
    )
  })

  it('chama o BFF com allowUnauthenticated', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await AppsPage())
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/apps',
      expect.objectContaining({ allowUnauthenticated: true }),
    )
  })

  it('developer-not-registered precedence: 404 → estado próprio (não erro 5xx)', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('not registered', 404, null))
    render(await AppsPage())
    expect(screen.getByText(/complete seu cadastro/i)).toBeInTheDocument()
    expect(screen.queryByText(/indispon[íi]ve/i)).toBeNull()
  })

  it('erro 5xx → estado de erro genérico', async () => {
    mockBffJson.mockRejectedValue(new BffApiError('boom', 502, null))
    render(await AppsPage())
    expect(screen.getByText(/indispon[íi]ve/i)).toBeInTheDocument()
  })

  it('sem apps → estado vazio + botão "Novo app" disponível', async () => {
    // 1ª chamada: apps (vazio); 2ª chamada: products (graceful empty).
    mockBffJson.mockResolvedValueOnce(makeResponse([])).mockResolvedValueOnce(noProducts)
    render(await AppsPage())
    expect(screen.getByText(/nenhuma aplica/i)).toBeInTheDocument()
    // F1.1: botão "Novo app" agora é funcional (não mais shell desabilitado).
    expect(screen.getByRole('button', { name: /novo app/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /novo app/i })).not.toBeDisabled()
  })

  it('lista os apps com link de detalhe', async () => {
    mockBffJson
      .mockResolvedValueOnce(
        makeResponse([
          makeApp({ id: 'a1', name: 'app-pagamentos' }),
          makeApp({ id: 'a2', name: 'app-agendamento' }),
        ]),
      )
      .mockResolvedValueOnce(noProducts)
    render(await AppsPage())
    const links = screen.getAllByRole('link', { name: /ver detalhes/i })
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute('href', '/apps/app-pagamentos')
    expect(links[1]).toHaveAttribute('href', '/apps/app-agendamento')
  })

  it('APPS-LINK-FALLBACK: name vazio mas id presente → link usa o id', async () => {
    mockBffJson
      .mockResolvedValueOnce(makeResponse([makeApp({ name: '', id: 'app-xyz' })]))
      .mockResolvedValueOnce(noProducts)
    render(await AppsPage())
    expect(
      screen.getByRole('link', { name: /ver detalhes/i }),
    ).toHaveAttribute('href', '/apps/app-xyz')
  })

  it('APPS-LINK-FALLBACK: name e id vazios → SEM link (sem href quebrado)', async () => {
    mockBffJson
      .mockResolvedValueOnce(makeResponse([makeApp({ name: '', id: '' })]))
      .mockResolvedValueOnce(noProducts)
    render(await AppsPage())
    expect(screen.queryByRole('link', { name: /ver detalhes/i })).toBeNull()
    expect(screen.getByText(/detalhe indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('encoda o identificador no href (displayName legado do Apigee com espaço)', async () => {
    mockBffJson
      .mockResolvedValueOnce(makeResponse([makeApp({ name: 'app com espaço', id: 'a9' })]))
      .mockResolvedValueOnce(noProducts)
    render(await AppsPage())
    expect(
      screen.getByRole('link', { name: /ver detalhes/i }),
    ).toHaveAttribute('href', '/apps/app%20com%20espa%C3%A7o')
  })
})
