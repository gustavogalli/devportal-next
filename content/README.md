# content/ — Phase 4 MDX content folder

Esta pasta abriga conteúdo estático MDX que vira páginas no App Router via
`pageExtensions: ['ts', 'tsx', 'js', 'jsx', 'mdx', 'md']` em next.config.ts.

## Quando usar

- **FAQ, Blog posts, landing pages, articles** — conteúdo majoritariamente
  texto com formatação rich.
- Tutoriais técnicos com code blocks (syntax highlighting via rehype-prism futuramente).

## Quando NÃO usar (continuar em `.tsx`)

- Páginas com lógica server-side (fetch BFF, redirects, auth gating).
- Forms interativos.
- Pages que precisam de generateMetadata dinâmico complexo.

## Como criar uma página MDX

1. Crie o arquivo `.mdx` em `src/app/<route>/page.mdx`:

```mdx
export const metadata = {
  title: 'Minha Página',
}

# Título

Conteúdo em **markdown**.

Link para [outra página](/apis) ou [externa](https://example.com).
```

2. Next.js automaticamente cria a rota `/<route>`.

## Customização de components

`mdx-components.tsx` no root mapeia:
- `<a>` → Next `<Link>` (links internos) ou `<a target=_blank>` (externos)
- `<h1>`, `<h2>`, `<h3>` → estilizados via design tokens (--font-size-*, --space-*)
- `<code>` → bg `--code-bg` + color `--code-text`
- `<blockquote>` → border-left brand + muted text

## Migração Q-FE-CONTENT-01

**Status:** decisão default = MDX (esta config). Reavaliar para Sanity/Strapi se
DASA precisar editor visual para non-devs autorarem content. Migration MDX →
Sanity é trivial (frontmatter → fields).

## Phase 4 milestones

| Item | Status |
|---|---|
| `@next/mdx` setup + mdx-components.tsx | ✅ Wave 12 batch 6 final |
| Exemplo `/blog/welcome-portal-dasa` MDX | ✅ |
| Migrar `/faq` para MDX (manter dados atuais) | ⏳ |
| Migrar `/contact` (conteúdo estático parte) | ⏳ |
| Drupal 13 nodes migration (article/page/landing/forum) | ⏳ Phase 4 maior |
| rehype-prism (syntax highlight) | ⏳ Phase 4 polish |
| Frontmatter parsing (date, tags) | ⏳ Phase 4 polish |
