'use client'

// Painel de erro reutilizável pelos error.tsx de cada segmento. Espelha o root
// error.tsx (mensagem sanitizada em produção, retry MANUAL via unstable_retry —
// nunca reload automático, lição do rollback Wave 4.1), mas com título/descrição
// e link de volta contextualizados ao segmento. Captura erros render-time DOS
// CHILDREN do segmento; erros no próprio layout sobem para o boundary pai.

import Link from 'next/link'
import { useEffect } from 'react'

type SegmentErrorProps = {
  error: Error & { digest?: string }
  unstable_retry: () => void
  title?: string
  description?: string
  backHref?: string
  backLabel?: string
  logTag?: string
}

// Não vazar `error.message` em produção — pode conter paths internos, queries
// SQL etc. Em dev mostramos a mensagem real p/ DX.
function safeErrorBody(error: Error & { digest?: string }): string {
  if (process.env.NODE_ENV !== 'production') {
    return error.message + (error.digest ? `\nDigest: ${error.digest}` : '')
  }
  return error.digest
    ? `ID: ${error.digest}`
    : 'Sem identificador disponível para este erro.'
}

export default function SegmentError({
  error,
  unstable_retry,
  title = 'Ocorreu um erro inesperado',
  description = 'Esta seção não pôde ser carregada. Você pode tentar novamente ou voltar.',
  backHref = '/',
  backLabel = 'Voltar ao início',
  logTag = '[segment/error]',
}: SegmentErrorProps) {
  useEffect(() => {
    console.error(logTag, error.message, { digest: error.digest })
  }, [error, logTag])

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
        {title}
      </h1>
      <p style={{ color: '#444', lineHeight: 1.55, marginBottom: '1rem' }}>{description}</p>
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
          href={backHref}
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
          {backLabel}
        </Link>
      </div>
    </section>
  )
}
