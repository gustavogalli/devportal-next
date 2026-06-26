import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ThemeToggle from './ThemeToggle'

// Phase 5 — ThemeToggle testes. F5.4 lote 2: + prefers-color-scheme + listener do SO.
// localStorage e matchMedia mockados via vi.stubGlobal (jsdom não os expõe).

function makeStorage() {
  let store: Record<string, string> = {}
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v
    },
    removeItem: (k: string) => {
      delete store[k]
    },
    clear: () => {
      store = {}
    },
    get length() {
      return Object.keys(store).length
    },
    key: (i: number) => Object.keys(store)[i] ?? null,
  }
}

// Instala um matchMedia mockável com disparo de 'change' para simular o SO.
function installMatchMedia(prefersDark: boolean) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>()
  const mql = {
    matches: prefersDark,
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners.add(cb)
    },
    removeEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners.delete(cb)
    },
    dispatch(matches: boolean) {
      this.matches = matches
      listeners.forEach((cb) => cb({ matches } as MediaQueryListEvent))
    },
  }
  vi.stubGlobal('matchMedia', () => mql)
  return mql
}

describe('ThemeToggle', () => {
  let storage: ReturnType<typeof makeStorage>

  beforeEach(() => {
    storage = makeStorage()
    vi.stubGlobal('localStorage', storage)
    document.documentElement.setAttribute('data-theme', 'light')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renderiza botão de tema', () => {
    render(<ThemeToggle />)
    expect(screen.getByRole('button', { name: /tema/i })).toBeInTheDocument()
  })

  it('clica e troca data-theme de light para dark', async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    await user.click(screen.getByRole('button', { name: /tema/i }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('segundo clique volta para light', async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)
    await user.click(screen.getByRole('button', { name: /tema/i }))
    await user.click(screen.getByRole('button', { name: /tema/i }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('persiste tema no localStorage após toggle', async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)
    await user.click(screen.getByRole('button', { name: /tema/i }))
    expect(storage.getItem('dasa-theme')).toBe('dark')
  })

  it('inicializa com dark quando localStorage contém dark', () => {
    storage.setItem('dasa-theme', 'dark')
    render(<ThemeToggle />)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('sem escolha salva, inicializa dark quando o SO prefere dark', () => {
    installMatchMedia(true)
    render(<ThemeToggle />)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('escolha salva tem precedência sobre a preferência do SO', () => {
    storage.setItem('dasa-theme', 'light')
    installMatchMedia(true)
    render(<ThemeToggle />)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('segue o SO em tempo real enquanto não houve escolha manual', () => {
    const mql = installMatchMedia(false)
    render(<ThemeToggle />)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    act(() => mql.dispatch(true))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('ignora mudança do SO após o usuário escolher manualmente', async () => {
    const user = userEvent.setup()
    const mql = installMatchMedia(false)
    render(<ThemeToggle />)
    await user.click(screen.getByRole('button', { name: /tema/i }))
    expect(storage.getItem('dasa-theme')).toBe('dark')
    act(() => mql.dispatch(false))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })
})
