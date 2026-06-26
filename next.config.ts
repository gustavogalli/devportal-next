import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";
import nextMdx from "@next/mdx";
import { routeAliases } from "./src/lib/routePaths";

// Phase 3 Wave 12 batch 6 — bundle analyzer ativado via env ANALYZE=true.
// Uso: `ANALYZE=true npm run build` → abre relatório no browser.
const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

// Phase 4 — MDX content foundation. Q-FE-CONTENT-01 default = MDX
// (decisão pode ser revertida; Sanity/Strapi viáveis se DASA precisar
// editor visual). Por ora: content/ folder com .mdx files renderizados
// via App Router page convention.
const withMDX = nextMdx({
  extension: /\.mdx?$/,
});

// Security headers aplicados globalmente.
// Wave 11.2 fix (review 2026-06-16):
// - CFG-V2-CSP-EVAL: removido 'unsafe-eval' do script-src (não é necessário
//   pra Next 16 SSR; era permissão excessiva, permite eval() em runtime).
// - CFG-V2-CSP-IMG: img-src apertado para *.dasa.com.br + data/blob.
// - 'unsafe-inline' mantido em script-src/style-src porque Next 16 ainda
//   injeta scripts inline no streaming SSR. Phase 6 hardening = nonces.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' fonts.googleapis.com",
      "font-src 'self' data: fonts.gstatic.com",
      "img-src 'self' data: blob: https://*.dasa.com.br",
      "connect-src 'self' https://*.dasa.com.br",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
      "object-src 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Phase 4 — habilitar .mdx + .md page files no App Router.
  pageExtensions: ["ts", "tsx", "js", "jsx", "mdx", "md"],
  // Standalone output produz bundle mínimo (server.js + node_modules tree
  // necessário). Em Phase 6 será rsync'd para /opt/devportal-next na VM HML
  // `linux-apigee-portal-drupal-hml-001` (mesma VM do Drupal atual). systemd
  // unit + Nginx reverse proxy 127.0.0.1:3000. NÃO Cloud Run, NÃO Docker.
  output: "standalone",

  // Garantir que módulos críticos do auth chain sejam copiados ao standalone.
  // Sem isso, Next.js trace pode missar bcryptjs/mysql2 (auth quebra em prod).
  // O padrão é "/**" (não "/**/*"): o matching do Next usa picomatch com
  // {contains:true}, e "/**/*" exige ≥2 segmentos → NÃO casa rotas de segmento
  // único (/, /dashboard, /apis, /apps, ...), deixando os bindings nativos fora
  // do .nft.json dessas rotas → MODULE_NOT_FOUND em HML (Linux). "/**" casa todas.
  outputFileTracingIncludes: {
    "/**": [
      "./node_modules/bcryptjs/**/*",
      "./node_modules/mysql2/**/*",
      "./node_modules/@node-rs/argon2/**/*",
      "./node_modules/@node-rs/argon2-linux-x64-gnu/**/*",
      "./node_modules/drizzle-orm/**/*",
      "./content/openapi/hml/apigee/**/*",
    ],
  },

  // metadata robots index=false em layout.tsx até Phase 6 (cutover).
  poweredByHeader: false,

  // VM HML usa Cloud Ops Agent para ingerir stdout/stderr em Cloud Logging
  // (mesmo padrão do Drupal atual). Telemetria do Next desabilitada por env
  // (NEXT_TELEMETRY_DISABLED) em .env.example.

  images: {
    // Phase 4 (legacy HML content): imagens vêm do portal HML.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "portal-desenvolvedor-01-hml.dasa.com.br",
      },
    ],
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      // Auditoria Next 16 #25/#98/#143 (parte não-gated). O streaming SSR do
      // Next 16 (static shell do root layout + loading.tsx por segmento + RSC
      // chunks) é entregue via chunked transfer, mas o Nginx da VM HML faz
      // buffering por padrão — acumula a resposta inteira antes de repassá-la,
      // anulando o streaming. X-Accel-Buffering: no é o sinal canônico do Nginx
      // para repassar os chunks imediatamente (doc Next 16 streaming.md →
      // "Reverse proxies"). Excluímos os assets imutáveis (_next/static|image),
      // que não fazem streaming e já têm cache agressivo. A diretiva Nginx
      // equivalente (proxy_buffering off no devportal-next.conf) segue gated
      // (deploy) — este header funciona independentemente da config do proxy.
      {
        source: "/((?!_next/static|_next/image).*)",
        headers: [{ key: "X-Accel-Buffering", value: "no" }],
      },
    ];
  },

  // Phase 3 Wave 12.1 fix (review 2026-06-16): implementa redirects para os
  // routeAliases declarados em src/lib/routePaths.ts. Sem isso, URLs antigas
  // do Drupal+React (/user/login, /workspace, etc.) caem em 404. Mantém URL
  // contract estável durante parallel-run + bookmarks preservados.
  async redirects() {
    return Object.entries(routeAliases).map(([from, to]) => ({
      source: from,
      destination: to,
      permanent: false, // não-permanente — Phase 6 pode reavaliar
    }));
  },
};

export default withBundleAnalyzer(withMDX(nextConfig));
