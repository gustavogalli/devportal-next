import type { Metadata } from 'next'
import Link from 'next/link'

// Per doc Next 16 (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/not-found.md`):
// - Next.js injeta `<meta name="robots" content="noindex" />` automaticamente
//   p/ páginas que retornam 404 — não precisamos repetir no metadata.
// - Status code: 404 em respostas não-streamed, 200 em streamed (SEO ainda
//   identifica pelo robots noindex injetado).

export const metadata: Metadata = {
  title: 'Página não encontrada',
  description: 'O caminho solicitado não existe neste portal.',
}

export default function NotFound() {
  return (
    <main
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
          color: '#666',
        }}
      >
        404
      </p>
      <h1 style={{ fontSize: '2rem', marginTop: '0.5rem', marginBottom: '0.75rem' }}>
        Página não encontrada
      </h1>
      <p style={{ color: '#444', lineHeight: 1.55, marginBottom: '1.5rem' }}>
        O caminho solicitado não existe neste portal.
      </p>
      <Link
        href="/"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          padding: '0.5rem 1rem',
          borderRadius: '0.375rem',
          background: '#111',
          color: '#fff',
          textDecoration: 'none',
        }}
      >
        Voltar ao início
      </Link>
    </main>
  )
}
