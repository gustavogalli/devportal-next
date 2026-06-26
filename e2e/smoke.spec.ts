import { test, expect } from '@playwright/test'

// Phase 3 Wave 12 batch 6 — Smoke e2e tests.
// Validam que páginas chave renderizam end-to-end (não-mocked) com SSR real
// + navegação client-side via Next/Link.
//
// Pre-req: `npx playwright install chromium` (uma vez no setup local/CI).
// Run: `npm run e2e`

test.describe('Home + navegação principal', () => {
  test('home renderiza heading + CTAs', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/Portal do Desenvolvedor DASA/i)
    await expect(page.getByRole('heading', { name: /APIs de saúde/i, level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: /Entrar para explorar APIs/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /Ver catálogo público/i })).toBeVisible()
  })

  test('clicar em "Entrar" navega para /signin', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: /Entrar para explorar APIs/i }).click()
    await expect(page).toHaveURL(/\/signin$/)
    await expect(page.getByRole('heading', { name: /Entrar no Portal/i })).toBeVisible()
  })

  test('clicar em "Ver catálogo público" navega para /apis', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: /Ver catálogo público/i }).click()
    await expect(page).toHaveURL(/\/apis$/)
    await expect(page.getByRole('heading', { name: /APIs disponíveis no DASA/i })).toBeVisible()
  })

  test('header navigation mostra links principais', async ({ page }) => {
    await page.goto('/')
    const header = page.getByRole('navigation', { name: /Navegação principal/i })
    await expect(header.getByRole('link', { name: /^APIs$/ })).toBeVisible()
    await expect(header.getByRole('link', { name: /^Products$/ })).toBeVisible()
    await expect(header.getByRole('link', { name: /^Docs$/ })).toBeVisible()
    await expect(header.getByRole('link', { name: /^Apps$/ })).toBeVisible()
    await expect(header.getByRole('link', { name: /^Entrar$/ })).toBeVisible()
  })
})

test.describe('Auth forms (UI only — Wave 11.1 plug action)', () => {
  test('signin tem campos email/password e submit disabled', async ({ page }) => {
    await page.goto('/signin')
    await expect(page.getByLabel(/Email/i)).toHaveAttribute('type', 'email')
    await expect(page.getByLabel(/Senha/i)).toHaveAttribute('type', 'password')
    await expect(page.getByRole('button', { name: /Entrar.*em construção/i })).toBeDisabled()
  })

  test('signup tem 5 campos + submit disabled', async ({ page }) => {
    await page.goto('/signup')
    await expect(page.getByLabel('Nome')).toBeVisible()
    await expect(page.getByLabel('Sobrenome')).toBeVisible()
    await expect(page.getByLabel('Email')).toBeVisible()
    await expect(page.getByLabel(/Senha \(mínimo 12 caracteres\)/i)).toBeVisible()
    await expect(page.getByLabel(/Confirme a senha/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /Criar conta.*em construção/i })).toBeDisabled()
  })

  test('forgot-password mostra disclaimer enumeration defense', async ({ page }) => {
    await page.goto('/forgot-password')
    await expect(page.getByText(/mesma mensagem independente do email existir/i)).toBeVisible()
  })
})

test.describe('Páginas autenticadas mostram empty-state (sem auth)', () => {
  test('/apis (não-auth) mostra empty-state com CTA login', async ({ page }) => {
    await page.goto('/apis')
    await expect(page.getByText(/Entre no portal para ver o catálogo/i)).toBeVisible()
    await expect(page.getByRole('link', { name: /^Entrar$/i })).toBeVisible()
  })

  test('/products (não-auth) mostra empty-state', async ({ page }) => {
    await page.goto('/products')
    await expect(page.getByRole('heading', { name: /Entre para ver os products/i })).toBeVisible()
  })

  test('/dashboard (não-auth) mostra empty-state', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: /Entre para acessar seu dashboard/i })).toBeVisible()
  })

  test('/admin (não-auth) mostra empty-state RequireAccess', async ({ page }) => {
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: /Entre no portal/i })).toBeVisible()
  })
})

test.describe('Static content placeholders (Phase 4 dep)', () => {
  test('/faq renderiza perguntas', async ({ page }) => {
    await page.goto('/faq')
    await expect(page.getByRole('heading', { name: /Perguntas frequentes/i, level: 1 })).toBeVisible()
    await expect(page.getByText(/Como crio uma conta/i)).toBeVisible()
  })

  test('/blog mostra placeholder', async ({ page }) => {
    await page.goto('/blog')
    await expect(page.getByText(/Blog em construção/i)).toBeVisible()
  })

  test('/contact mostra email de suporte', async ({ page }) => {
    await page.goto('/contact')
    await expect(page.getByText(/suporte-devportal@dasa\.com\.br/i)).toBeVisible()
  })
})

test.describe('Redirects URL contract (next.config.ts)', () => {
  test('/user/login → /signin', async ({ page }) => {
    await page.goto('/user/login')
    await expect(page).toHaveURL(/\/signin$/)
  })

  test('/workspace → /dashboard', async ({ page }) => {
    await page.goto('/workspace')
    await expect(page).toHaveURL(/\/dashboard$/)
  })

  test('/auth → /signin', async ({ page }) => {
    await page.goto('/auth')
    await expect(page).toHaveURL(/\/signin$/)
  })
})

test.describe('Security headers globais (next.config.ts)', () => {
  test('/api/health retorna security headers', async ({ request }) => {
    const response = await request.get('/api/health')
    expect(response.status()).toBe(200)
    const headers = response.headers()
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['x-frame-options']).toBe('DENY')
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(headers['strict-transport-security']).toContain('max-age=63072000')
    expect(headers['content-security-policy']).toContain("default-src 'self'")
    // Wave 11.2 fix: unsafe-eval removido
    expect(headers['content-security-policy']).not.toContain("'unsafe-eval'")
  })
})
