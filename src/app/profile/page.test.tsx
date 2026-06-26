import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProfilePage from './page'
import { bffJson } from '@/lib/bffClient'
import type { Profile } from '@/lib/profileService'
import type { PublicAccessPayload } from '@/lib/partnerAccess'

// Phase 3 Wave 12 batch 4 — Profile (/profile). Async Server Component →
// bffJson('/api/portal/profile', { allowUnauthenticated }). Estados:
// não-autenticado (null → CTA login), erro (throw), ok. Edge case APPCOUNT-0.
vi.mock('@/lib/bffClient', () => ({ bffJson: vi.fn() }))
const mockBffJson = vi.mocked(bffJson)

function makeAccess(o: Partial<PublicAccessPayload> = {}): PublicAccessPayload {
  return {
    enabled: true,
    approvalEnabled: true,
    emailNotificationsReady: false,
    fallbackMode: 'deny',
    bypass: false,
    domain: 'parceiro.com.br',
    partnerLabel: 'Parceiro X',
    group: 'Grupo Resultados',
    matchedRules: [],
    allowedProducts: [],
    allowedApiSlugs: [],
    message: '',
    ...o,
  }
}

function makeProfile(o: Partial<Profile> = {}): Profile {
  return {
    uid: 'u-1',
    email: 'ana@dasa.com.br',
    username: 'ana',
    firstName: '',
    lastName: '',
    displayName: 'ana',
    developerId: null,
    roles: ['authenticated'],
    appCount: 2,
    partnerAccess: makeAccess(),
    ...o,
  }
}

/** Valor do <dd> que segue o <dt> com o texto dado. */
function metaValue(term: string): string {
  const dt = screen.getByText(term)
  return dt.nextElementSibling?.textContent ?? ''
}

describe('Profile page (/profile)', () => {
  beforeEach(() => {
    mockBffJson.mockReset()
  })

  it('não autenticado (BFF null) → CTA de login', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await ProfilePage())
    expect(screen.getByRole('link', { name: /entrar/i })).toHaveAttribute(
      'href',
      '/signin',
    )
  })

  it('chama o BFF com allowUnauthenticated', async () => {
    mockBffJson.mockResolvedValue(null)
    render(await ProfilePage())
    expect(mockBffJson).toHaveBeenCalledWith(
      '/api/portal/profile',
      expect.objectContaining({ allowUnauthenticated: true }),
    )
  })

  it('BFF falha → estado de erro', async () => {
    mockBffJson.mockRejectedValue(new Error('boom'))
    render(await ProfilePage())
    expect(screen.getByText(/indispon[íi]vel/i)).toBeInTheDocument()
  })

  it('renderiza nome de exibição e e-mail', async () => {
    mockBffJson.mockResolvedValue(makeProfile({ displayName: 'ana', email: 'ana@dasa.com.br' }))
    render(await ProfilePage())
    expect(
      screen.getByRole('heading', { level: 2, name: 'ana' }),
    ).toBeInTheDocument()
    expect(screen.getByText('ana@dasa.com.br')).toBeInTheDocument()
  })

  it('mostra a inicial do nome no avatar', async () => {
    mockBffJson.mockResolvedValue(makeProfile({ displayName: 'ana' }))
    render(await ProfilePage())
    expect(screen.getByText('A', { exact: true })).toBeInTheDocument()
  })

  it('lista os papéis do usuário', async () => {
    mockBffJson.mockResolvedValue(
      makeProfile({ roles: ['authenticated', 'administrator'] }),
    )
    render(await ProfilePage())
    expect(metaValue('Papéis')).toMatch(/authenticated, administrator/)
  })

  it('developerId ausente → mostra travessão', async () => {
    mockBffJson.mockResolvedValue(makeProfile({ developerId: null }))
    render(await ProfilePage())
    expect(metaValue('Developer ID')).toBe('—')
  })

  it('developerId presente → mostra o valor', async () => {
    mockBffJson.mockResolvedValue(makeProfile({ developerId: 'dev-abc-123' }))
    render(await ProfilePage())
    expect(metaValue('Developer ID')).toBe('dev-abc-123')
  })

  it('APPCOUNT-0: appCount=0 renderiza "0" (não some)', async () => {
    mockBffJson.mockResolvedValue(makeProfile({ appCount: 0 }))
    render(await ProfilePage())
    expect(metaValue('Apps registrados')).toBe('0')
  })

  it('appCount > 0 renderiza a contagem', async () => {
    mockBffJson.mockResolvedValue(makeProfile({ appCount: 5 }))
    render(await ProfilePage())
    expect(metaValue('Apps registrados')).toBe('5')
  })
})
