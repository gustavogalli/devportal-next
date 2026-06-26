import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import AppShellFallback from './AppShellFallback'

// Fallback do <Suspense> que envolve o shell auth-aware no root layout. É um
// Server Component síncrono e puro — testável diretamente (igual PageSkeleton),
// ao contrário do shell async que só roda no render RSC real.
describe('AppShellFallback', () => {
  it('expõe um status de carregamento acessível', () => {
    render(<AppShellFallback />)
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByText('Carregando…')).toBeInTheDocument()
  })

  it('não revela estado de autenticação (é enviado antes de auth() resolver)', () => {
    const { container } = render(<AppShellFallback />)
    // O fallback faz parte do static shell — não pode "vazar" sidebar/sair nem
    // CTAs públicos de entrar/cadastrar, pois a sessão ainda não foi resolvida.
    expect(container.textContent).not.toMatch(/sair|entrar|cadastr/i)
  })

  it('marca a moldura decorativa como aria-hidden', () => {
    const { container } = render(<AppShellFallback />)
    const bar = container.querySelector('.app-shell-fallback-bar')
    expect(bar).not.toBeNull()
    expect(bar).toHaveAttribute('aria-hidden', 'true')
  })

  it('não renderiza children (a página monta no shell real, não no fallback)', () => {
    // O fallback é um literal sem props de conteúdo — garante que ninguém
    // reintroduza {children} aqui (causaria render duplo + suspensão da página).
    expect(AppShellFallback.length).toBe(0)
  })
})
