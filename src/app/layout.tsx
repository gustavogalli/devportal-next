import type { Metadata } from 'next'
import { Geist } from 'next/font/google'
import { Suspense } from 'react'
import AuthAwareShell from '@/components/AuthAwareShell'
import AppShellFallback from '@/components/AppShellFallback'
import SkipLink from '@/components/SkipLink'
import { themeInitScript } from '@/lib/theme'
import './globals.css'

// Phase 5 (re)entregue 2026-06-19 — layout auth-aware.
// Auditoria Next 16 #36: o root layout era async e fazia `await auth()` no topo,
// tirando o layout do "static shell" e bloqueando o envio do <html>/<head>/<body>
// até a sessão resolver (latência de JWT + query no Cloud SQL no TTFB de TODA
// rota). Agora o layout é síncrono e delega o shell auth-aware ao AuthAwareShell
// (Server Component async) sob <Suspense>: o static shell + fallback vão no
// primeiro byte e o shell faz streaming quando auth() resolve. O streaming só
// chega ao usuário se o reverse proxy não bufferizar — daí o X-Accel-Buffering:
// no em next.config.ts (a diretiva Nginx equivalente segue gated).

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: {
    default: 'Portal do Desenvolvedor DASA',
    template: '%s — Portal do Desenvolvedor DASA',
  },
  description:
    'Portal do Desenvolvedor DASA — catálogo de APIs Apigee, gestão de apps e credenciais, documentação OpenAPI.',
  applicationName: 'Portal do Desenvolvedor DASA',
  robots: {
    // ⚠️ PHASE 6 CUTOVER — flipar para `index: true, follow: true` quando
    // portal estiver em produção substituindo Drupal+React em portal-desenvolvedor-01.dasa.com.br
    index: false,
    follow: false,
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    // suppressHydrationWarning: o script anti-flash ajusta data-theme no client
    // antes da hidratação (a partir do localStorage / prefers-color-scheme), o
    // que é um mismatch deliberado com o 'light' renderizado no servidor.
    <html
      lang="pt-BR"
      data-theme="light"
      className={geistSans.variable}
      suppressHydrationWarning
    >
      <body>
        {/* Anti-flash de tema: roda síncrono antes do 1º paint (F5.4). */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* Primeiro tabulável: pular navegação → #main-content (WCAG 2.4.1). */}
        <SkipLink />
        <Suspense fallback={<AppShellFallback />}>
          <AuthAwareShell>{children}</AuthAwareShell>
        </Suspense>
      </body>
    </html>
  )
}
