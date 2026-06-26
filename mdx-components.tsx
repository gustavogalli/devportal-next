import type { MDXComponents } from 'mdx/types'
import Link from 'next/link'

// Phase 4 — MDX components customizados para conteúdo do portal DASA.
// Mapeia tags HTML padrão para componentes Next (Link em vez de anchor)
// e aplica design tokens já existentes em globals.css.
//
// Next 16 requer este arquivo no root quando @next/mdx é habilitado.

export function useMDXComponents(components: MDXComponents): MDXComponents {
  return {
    // Links MDX viram Next/Link quando href é interno (não https?://).
    // Big review MED-06 fix (2026-06-16): safe fallback href='#' quando ausente
    // + rel="noopener noreferrer" sempre que target=_blank.
    a: ({ href, children, ...props }) => {
      const isExternal = typeof href === 'string' && /^https?:\/\//.test(href)
      if (!href || isExternal) {
        return (
          <a
            href={href ?? '#'}
            {...(isExternal ? { rel: 'noopener noreferrer', target: '_blank' } : {})}
            {...props}
          >
            {children}
          </a>
        )
      }
      return (
        <Link href={href} {...props}>
          {children}
        </Link>
      )
    },

    // Headings com design tokens DASA já aplicados via CSS global.
    h1: ({ children, ...props }) => <h1 {...props}>{children}</h1>,
    h2: ({ children, ...props }) => (
      <h2 style={{ fontSize: 'var(--font-size-lg)', marginTop: 'var(--space-5)' }} {...props}>
        {children}
      </h2>
    ),
    h3: ({ children, ...props }) => (
      <h3 style={{ marginTop: 'var(--space-4)' }} {...props}>
        {children}
      </h3>
    ),

    code: ({ children, ...props }) => (
      <code
        style={{
          background: 'var(--code-bg)',
          color: 'var(--code-text)',
          padding: '2px 6px',
          borderRadius: 'var(--radius-sm)',
          fontFamily: 'monospace',
        }}
        {...props}
      >
        {children}
      </code>
    ),

    blockquote: ({ children, ...props }) => (
      <blockquote
        style={{
          borderLeft: '4px solid var(--brand)',
          paddingLeft: 'var(--space-4)',
          color: 'var(--muted)',
          margin: 'var(--space-4) 0',
        }}
        {...props}
      >
        {children}
      </blockquote>
    ),

    ...components,
  }
}
