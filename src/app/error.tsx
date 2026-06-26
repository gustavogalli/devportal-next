'use client'

// Error boundary do App Router. Captura erros render-time DOS CHILDREN do
// root layout — não captura erros no PRÓPRIO root layout (isso é trabalho do
// `global-error.tsx`).
//
// Lições críticas do rollback Wave 4.1 (2026-06-16):
// - NUNCA `window.location.reload()` automático aqui.
// - O App Router já oferece `unstable_retry()` (introduzido em Next 16.2.0)
//   que re-fetcha + re-renderiza Server Components dentro do boundary.
//   Vide doc `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md`
//   linhas 117-153.
// - `reset()` ainda existe para casos onde só queremos zerar state SEM
//   re-fetch — não é o nosso caso (geralmente é chunk fail / network).

import Link from 'next/link'
import { useEffect } from 'react'

type ErrorPageProps = {
  error: Error & { digest?: string }
  unstable_retry: () => void
}

// Não vazar `error.message` em produção — pode conter stack traces, paths
// internos, queries SQL etc. Em dev mostramos a mensagem real p/ DX.
function safeErrorBody(error: Error & { digest?: string }): string {
  if (process.env.NODE_ENV !== 'production') {
    return error.message + (error.digest ? `\nDigest: ${error.digest}` : '')
  }
  return error.digest
    ? `ID: ${error.digest}`
    : 'Sem identificador disponível para este erro.'
}

export default function AppError({ error, unstable_retry }: ErrorPageProps) {
  useEffect(() => {
    // Cloud Logging captura stderr/stdout do server; client-side logs ficam só
    // no DevTools. Phase 2+: forward via fetch para um endpoint /api/log.
    console.error('[app/error]', error.message, { digest: error.digest })
  }, [error])

  return (
    <section
      role="alert"
      style={{
        padding: '3rem 1.5rem',
        maxWidth: '48rem',
        margin: '0 auto',
        fontFamily: 'var(--font-geist-sans), system-ui, sans-serif',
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
        Erro
      </p>
      <h1 style={{ fontSize: '1.875rem', marginTop: '0.5rem', marginBottom: '0.75rem' }}>
        Ocorreu um erro inesperado
      </h1>
      <p style={{ color: '#444', lineHeight: 1.55, marginBottom: '1rem' }}>
        A página não pôde ser carregada. Você pode tentar novamente ou voltar ao início.
      </p>
      <pre
        style={{
          background: '#f4f4f5',
          padding: '0.75rem 1rem',
          borderRadius: '0.5rem',
          fontSize: '0.875rem',
          overflowX: 'auto',
          color: '#333',
          whiteSpace: 'pre-wrap',
        }}
      >
        {safeErrorBody(error)}
      </pre>
      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
        <button
          type="button"
          onClick={() => unstable_retry()}
          style={{
            background: '#111',
            color: '#fff',
            border: 'none',
            borderRadius: '0.375rem',
            padding: '0.5rem 1rem',
            cursor: 'pointer',
          }}
        >
          Tentar novamente
        </button>
        <Link
          href="/"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '0.5rem 1rem',
            borderRadius: '0.375rem',
            border: '1px solid #d4d4d8',
            color: '#111',
            textDecoration: 'none',
          }}
        >
          Voltar ao início
        </Link>
      </div>
    </section>
  )
}
