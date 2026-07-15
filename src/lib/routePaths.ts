// Phase 3 — port direto de devportal-react/src/routes/routePaths.ts.
// Mantém URLs estáveis vs Drupal+React legado durante parallel-run (não
// quebra bookmarks ou docs já compartilhadas com developers).
//
// Em Next App Router, paths são file-based (src/app/<path>/page.tsx). Estas
// constantes servem como single source of truth para links (Link href={X})
// + Drupal redirect map (Nginx config Phase 6).

export const routePaths = {
  home: '/',
  designSystem: '/design-system',
  authRedirect: '/auth',
  signIn: '/signin',
  signUp: '/signup',
  forgotPassword: '/forgot-password',
  user: '/user',
  userLogin: '/user/login',
  userRegister: '/user/register',
  userPassword: '/user/password',
  dashboard: '/dashboard',
  workspace: '/workspace',
  profile: '/profile',
  userProfile: '/user/profile',
  apis: '/apis',
  products: '/products',
  catalog: '/catalog',
  terms: '/terms',
  docs: '/docs',
  apps: '/apps',
  portalAdmin: '/portal-admin',
  adminPortal: '/admin-portal',
  admin: '/admin',
  adminUsers: '/admin/users',
  adminContent: '/admin/content',
  adminTaxonomy: '/admin/taxonomy',
  adminRoles: '/admin/roles',
  adminExtend: '/admin/extend',
  adminPlatformSync: '/admin/platform-sync',
  categories: '/categories',
  developerApps: '/developer-apps',
  blog: '/blog',
  faq: '/faq',
  contact: '/contact',
  search: '/search',
  states: '/states',
  // Wave 11.1.1 (2026-06-16) — fluxo Drupal admin-approval + emails.
  verifyEmail: '/verify-email',
  resetPassword: '/reset-password',
} as const

export type RoutePath = (typeof routePaths)[keyof typeof routePaths]

/**
 * Aliases que devem virar redirects em next.config.ts (path → canonical).
 * Mantém URL contract anterior estável.
 */
export const routeAliases: Record<string, RoutePath> = {
  '/auth': routePaths.signIn,
  '/user/login': routePaths.signIn,
  '/user/register': routePaths.signUp,
  '/user/password': routePaths.forgotPassword,
  '/user/profile': routePaths.profile,
  '/workspace': routePaths.apis,
  '/admin-portal': routePaths.admin,
  '/portal-admin': routePaths.admin,
}
