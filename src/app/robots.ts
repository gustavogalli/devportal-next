import type { MetadataRoute } from 'next'

// File convention App Router — Next.js gera `/robots.txt` automaticamente.
// Vide doc `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/`.
//
// Phase 1 / 1.x / 2-5: portal greenfield NÃO substitui ainda o Drupal+React
// legado em produção — bloqueamos crawlers tanto no `<meta robots>` (no
// `layout.tsx`) quanto via robots.txt (este arquivo). Defesa em camadas.
//
// ⚠️ PHASE 6 CUTOVER — substituir o `disallow: '/'` por allow seletivo
// (mantendo `/api/*` bloqueado).

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      disallow: '/',
    },
  }
}
