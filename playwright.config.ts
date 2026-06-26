import { defineConfig, devices } from '@playwright/test'

// Phase 3 Wave 12 batch 6 — Playwright e2e config para devportal-next.
// Smoke tests + a11y validation (axe-core) sobre as 14 UI pages portadas
// em Phase 3.
//
// IMPORTANTE — browsers Playwright NÃO baixados automaticamente em CI/local
// devido ao tamanho (~200MB chromium). Rodar primeira vez:
//   npx playwright install chromium
//
// Testes não rodam em vitest (excluídos via testIgnore no vitest.config.ts).

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run start',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
