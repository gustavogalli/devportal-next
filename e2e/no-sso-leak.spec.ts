import { test, expect } from '@playwright/test'

// Wave 13 follow-up (2026-06-16) — owner cravou: SEM SSO, SEM OIDC, SEM SAML.
// Q-FE-AUTH-01 V3 + Q-ARCH-03 ANSWERED-DEPRECATED confirmam.
//
// Este test garante via e2e Playwright que **NENHUMA página pública**
// referencia esses termos no texto visível. Defesa contra regressão futura
// (e.g., MDX content adicionado por engano, copy/paste de devportal-react legacy).

const FORBIDDEN_TERMS = [
  /\bSSO\b/i,
  /\bOIDC\b/i,
  /\bSAML\b/i,
  /\bIdP\b/i,
  /Drupal SSO/i,
  /aguardando configura[cç][aã]o/i,
  /SSO corporativo/i,
  /acesso corporativo/i, // copy do devportal-react legacy
]

const PUBLIC_PAGES = [
  '/',
  '/signin',
  '/signup',
  '/forgot-password',
  '/apis',
  '/products',
  '/dashboard',
  '/profile',
  '/apps',
  '/admin',
  '/faq',
  '/blog',
  '/blog/welcome-portal-dasa',
  '/contact',
]

for (const path of PUBLIC_PAGES) {
  test(`no SSO/OIDC/SAML leak em ${path}`, async ({ page }) => {
    await page.goto(path)
    await page.waitForLoadState('networkidle')

    const bodyText = await page.evaluate(() => document.body.innerText)
    for (const pattern of FORBIDDEN_TERMS) {
      expect(bodyText).not.toMatch(pattern)
    }
  })
}
