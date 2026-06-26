'use client'

// global-error.tsx é o fallback DE ÚLTIMO recurso do App Router — captura
// erros que ocorrem no ROOT layout (`src/app/layout.tsx`) ou no template
// imediatamente acima. `error.tsx` não cobre isso (per doc Next 16:
// `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md`).
//
// Quando este componente renderiza, o root layout NÃO está ativo — por isso
// precisamos do `<html>` + `<body>` aqui. Mantemos zero dependências (sem
// next/font, sem next/link, sem CSS modules, sem globals.css) p/ ele
// funcionar mesmo quando o pipeline de assets quebrar — daí estilos INLINE
// e fonte system fallback (`system-ui, -apple-system, ...`).
//
// Lição CRÍTICA do rollback Wave 4.1: NUNCA `window.location.reload()`
// automático. O usuário clica em "Tentar novamente" e o App Router decide
// via `unstable_retry()` se reexecuta server components / fetches.

import { useEffect } from 'react'

type GlobalErrorProps = {
  error: Error & { digest?: string }
  unstable_retry: () => void
}

export default function GlobalError({ error, unstable_retry }: GlobalErrorProps) {
  useEffect(() => {
    console.error('[app/global-error]', error.message, { digest: error.digest })
  }, [error])

  return (
    <html lang="pt-BR">
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
          color: '#111',
          background: '#fafafa',
        }}
      >
        <main
          role="alert"
          style={{
            padding: '3rem 1.5rem',
            maxWidth: '48rem',
            margin: '0 auto',
          }}
        >
          <p
            style={{
              fontSize: '0.75rem',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#a30000',
            }}
          >
            Erro crítico
          </p>
          <h1
            style={{
              fontSize: '1.875rem',
              marginTop: '0.5rem',
              marginBottom: '0.75rem',
            }}
          >
            Não foi possível carregar o portal
          </h1>
          <p style={{ color: '#444', lineHeight: 1.55, marginBottom: '1rem' }}>
            Ocorreu um erro inesperado no carregamento inicial. Tente novamente em
            instantes. Se o problema persistir, abra um chamado citando o
            identificador abaixo.
          </p>
          {error.digest ? (
            <pre
              style={{
                background: '#f4f4f5',
                padding: '0.75rem 1rem',
                borderRadius: '0.5rem',
                fontSize: '0.875rem',
                color: '#333',
              }}
            >
              ID: {error.digest}
            </pre>
          ) : null}
          <button
            type="button"
            onClick={() => unstable_retry()}
            style={{
              marginTop: '1.5rem',
              background: '#111',
              color: '#fff',
              border: 'none',
              borderRadius: '0.375rem',
              padding: '0.5rem 1rem',
              cursor: 'pointer',
              fontSize: '1rem',
            }}
          >
            Tentar novamente
          </button>
        </main>
      </body>
    </html>
  )
}
