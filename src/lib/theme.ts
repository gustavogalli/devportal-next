// Tema claro/escuro — fonte única da resolução de tema. F5.4 lote 2.
//
// Compartilhado entre o server (layout injeta `themeInitScript`) e o client
// (ThemeToggle usa `resolveInitialTheme`). Módulo puro: sem React, sem I/O,
// sem 'server-only' — pode ser importado dos dois lados.

export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'dasa-theme'

// Resolve o tema inicial: a escolha explícita do usuário (localStorage) tem
// precedência; na ausência ou com valor inválido, segue o SO (prefers-color-scheme).
export function resolveInitialTheme(saved: string | null, prefersDark: boolean): Theme {
  if (saved === 'dark' || saved === 'light') return saved
  return prefersDark ? 'dark' : 'light'
}

// Script anti-flash: roda síncrono antes do primeiro paint (injetado no topo do
// <body>), sem React e sem import, e seta data-theme no <html> a partir do
// localStorage ou da preferência do SO. Sem ele, o tema só seria aplicado
// pós-hidratação (flash de tema errado). A lógica espelha resolveInitialTheme;
// mantido mínimo e tolerante a falhas (modo privado pode lançar no localStorage).
export const themeInitScript = `(function(){try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');var t=(s==='dark'||s==='light')?s:((window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light');document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`
