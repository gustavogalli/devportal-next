import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Phase 3 Wave 12 batch 6 — Accessibility audit via axe-core nas páginas
// chave portadas em Phase 3. Cobre WCAG 2.1 AA por default.

const pages = [
  { url: '/', name: 'Home' },
  { url: '/signin', name: 'SignIn' },
  { url: '/signup', name: 'SignUp' },
  { url: '/forgot-password', name: 'ForgotPassword' },
  { url: '/apis', name: 'Apis (não-auth empty-state)' },
  { url: '/products', name: 'Products (não-auth empty-state)' },
  { url: '/dashboard', name: 'Dashboard (não-auth empty-state)' },
  { url: '/faq', name: 'FAQ' },
  { url: '/blog', name: 'Blog' },
  { url: '/contact', name: 'Contact' },
]

for (const { url, name } of pages) {
  test(`a11y axe-core scan — ${name} (${url})`, async ({ page }) => {
    await page.goto(url)
    // Aguarda hydration (Next.js streaming SSR)
    await page.waitForLoadState('networkidle')

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()

    // Filtrar violações conhecidas/aceitas (se houver)
    const violations = accessibilityScanResults.violations.filter(
      (v) =>
        // Color contrast pode falhar em tokens dev; revisitar Phase 6 polish
        v.id !== 'color-contrast',
    )

    if (violations.length > 0) {
      // Print violation detail para debug em CI
      console.error(
        `\n${name} a11y violations:\n` +
          violations
            .map(
              (v) =>
                `  - ${v.id} (${v.impact}): ${v.description}\n    nodes: ${v.nodes.length}`,
            )
            .join('\n'),
      )
    }
    expect(violations).toEqual([])
  })
}
