'use client'

import { useEffect, useState } from 'react'
import { resolveInitialTheme, THEME_STORAGE_KEY, type Theme } from '@/lib/theme'

// Phase 5 — ThemeToggle. F5.4 lote 2: respeita prefers-color-scheme.
// Client Component: aplica data-theme no <html> + persiste a escolha em
// localStorage. O script anti-flash do layout (themeInitScript) já resolveu o
// data-theme antes do paint — aqui só sincronizamos o estado do ícone com o
// tema resolvido (sem novo flash) e seguimos o SO em tempo real enquanto o
// usuário não tiver feito uma escolha explícita.

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light')

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    const initial = resolveInitialTheme(saved, mq?.matches ?? false)
    // Sync pós-hidratação INTENCIONAL: o SSR renderiza 'light' (default estático
    // do layout) e o script anti-flash já ajustou o data-theme; aqui só
    // alinhamos o estado do componente ao tema real. Evita hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(initial)
    document.documentElement.setAttribute('data-theme', initial)

    // Segue a preferência do SO em tempo real, mas só enquanto não houver
    // escolha manual salva — após o primeiro toggle, a escolha do usuário manda.
    function onSystemChange(event: MediaQueryListEvent) {
      if (localStorage.getItem(THEME_STORAGE_KEY)) return
      const next: Theme = event.matches ? 'dark' : 'light'
      setTheme(next)
      document.documentElement.setAttribute('data-theme', next)
    }
    mq?.addEventListener('change', onSystemChange)
    return () => mq?.removeEventListener('change', onSystemChange)
  }, [])

  function toggle() {
    const next: Theme = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    document.documentElement.setAttribute('data-theme', next)
    localStorage.setItem(THEME_STORAGE_KEY, next)
  }

  return (
    <button
      type="button"
      className="button ghost theme-toggle"
      aria-label={`Alternar tema (atual: ${theme})`}
      onClick={toggle}
      title="Alternar tema claro/escuro"
    >
      {theme === 'light' ? '☽' : '☀'}
    </button>
  )
}
