import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveInitialTheme, themeInitScript, THEME_STORAGE_KEY } from './theme'

// F5.4 lote 2 — resolução de tema claro/escuro respeitando prefers-color-scheme
// + script anti-flash. A escolha salva pelo usuário tem precedência sobre o SO.

describe('resolveInitialTheme', () => {
  it('respeita a escolha salva "dark" mesmo com SO claro', () => {
    expect(resolveInitialTheme('dark', false)).toBe('dark')
  })

  it('respeita a escolha salva "light" mesmo com SO escuro', () => {
    expect(resolveInitialTheme('light', true)).toBe('light')
  })

  it('sem escolha salva, segue o SO escuro (prefers-color-scheme: dark)', () => {
    expect(resolveInitialTheme(null, true)).toBe('dark')
  })

  it('sem escolha salva, segue o SO claro', () => {
    expect(resolveInitialTheme(null, false)).toBe('light')
  })

  it('valor salvo inválido cai na preferência do SO', () => {
    expect(resolveInitialTheme('roxo', true)).toBe('dark')
    expect(resolveInitialTheme('', false)).toBe('light')
  })
})

describe('themeInitScript (conteúdo)', () => {
  it('referencia a chave de storage, prefers-color-scheme e data-theme', () => {
    expect(themeInitScript).toContain(THEME_STORAGE_KEY)
    expect(themeInitScript).toContain('prefers-color-scheme: dark')
    expect(themeInitScript).toContain('data-theme')
  })

  it('é tolerante a falhas (envolto em try/catch)', () => {
    expect(themeInitScript).toContain('try')
    expect(themeInitScript).toContain('catch')
  })
})

describe('themeInitScript (execução em jsdom — prova anti-flash)', () => {
  function makeStorage(seed: Record<string, string> = {}) {
    let store = { ...seed }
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

  function stubMatchMedia(prefersDark: boolean) {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: prefersDark && q.includes('dark'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
  }

  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
  })

  it('aplica data-theme="dark" quando o SO prefere dark e não há escolha salva', () => {
    vi.stubGlobal('localStorage', makeStorage())
    stubMatchMedia(true)
    new Function(themeInitScript)()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('aplica a escolha salva acima da preferência do SO', () => {
    vi.stubGlobal('localStorage', makeStorage({ [THEME_STORAGE_KEY]: 'light' }))
    stubMatchMedia(true)
    new Function(themeInitScript)()
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('não lança quando localStorage falha (modo privado)', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError')
      },
    })
    stubMatchMedia(false)
    expect(() => new Function(themeInitScript)()).not.toThrow()
  })
})
