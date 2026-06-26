# Existing Work Inventory — 2026-06-16

> Companion to `master-discovery-2026-06-16.md`. Per-item classification.
> READY_KEEP itens NÃO devem ser modificados.

---

## A. Auth flow (e-mail + senha + approval)

| Item | Path | Classificação | Justificativa |
|---|---|---|---|
| Register service | `src/lib/auth/registerService.ts` + test | READY_KEEP | Wave 11.1.1 SubTask 2 — testado |
| Register route | `src/app/api/auth/register/route.ts` | READY_IMPROVE_OPTIONAL | Verificar `route.test.ts` na Phase 1 |
| Verify-email route | `src/app/api/auth/verify-email/route.ts` | READY_IMPROVE_OPTIONAL | Notifica admins via `notifyAdminsNewPendingUser` (já testado no serviço) |
| Verify-email page | `src/app/verify-email/page.tsx` | READY_KEEP | |
| Password reset route | `src/app/api/auth/password-reset/route.ts` | PARTIAL_COMPLETE | Único endpoint para forgot + reset — confirmar contrato e cobertura |
| Forgot-password page | `src/app/forgot-password/page.tsx` | READY_KEEP | |
| NextAuth catchall | `src/app/api/auth/[...nextauth]/route.ts` | READY_KEEP | Credentials provider — não mexer |
| Signin/Signup pages | `src/app/signin/page.tsx` + `signup/page.tsx` | READY_KEEP | |
| Admin approval service | `src/lib/auth/adminApprovalService.ts` + test | BUG_FIX | 25 findings adversarial review (5 HIGH, 10 MED, 10 LOW) |
| Admin approve route | `src/app/api/portal/admin/users/[uid]/approve/route.ts` | BUG_FIX | LOGIC-02, LOGIC-05 |
| Admin block route | `src/app/api/portal/admin/users/[uid]/block/route.ts` | BUG_FIX | LOGIC-04, LOGIC-13 |
| Admin unblock route | `src/app/api/portal/admin/users/[uid]/unblock/route.ts` | BUG_FIX | LOGIC-03 |
| Admin users list route | `src/app/api/portal/admin/users/route.ts` | READY_KEEP | Sólida (LOGIC-08 documentado como Phase 6.1 limitation) |
| Admin users page | `src/app/admin/users/page.tsx` | BUG_FIX | LOGIC-01 (form HTML nativo quebrado) + LOGIC-19 (CSS classes ausentes) |
| Email templates | `src/lib/auth/emailTemplates.ts` + test | READY_KEEP | |
| Resend verification route | — | MISSING_IMPLEMENT | Phase 3 |
| Change password route | — | MISSING_IMPLEMENT | Phase 3 |
| Resend activation route | — | MISSING_IMPLEMENT | Phase 3 |
| Audit auth-events read endpoint | — | MISSING_IMPLEMENT | Phase 8 |

---

## B. User/store layer

| Item | Path | Classificação |
|---|---|---|
| usersStore (Drupal mirror MySQL) | `src/lib/usersStore.ts` + test | READY_KEEP (Phase 6.1 write-throw é INTENCIONAL) |
| userStoreTypes (interface) | `src/lib/userStoreTypes.ts` | READY_KEEP |
| userService facade | `src/lib/userService.ts` + test | READY_KEEP |
| passwordHash (argon2id + bcrypt) | `src/lib/passwordHash.ts` + test | READY_KEEP |
| Drizzle schemas | `src/db/schema.ts` + `auth_tokens_schema.ts` | READY_KEEP |
| Tokens service (one-time) | `src/lib/tokens/*` + tests | READY_KEEP |

---

## C. RBAC / Session

| Item | Path | Classificação |
|---|---|---|
| adminGuard | `src/lib/adminGuard.ts` + test | READY_KEEP |
| serverSession | `src/lib/serverSession.ts` + test | READY_KEEP |
| auth helpers | `src/lib/auth.ts` + test | READY_KEEP |
| RequireAccess SSR component | `src/components/RequireAccess.tsx` + test | READY_KEEP |

---

## D. Apigee + Apps + Products + Catalog

| Item | Path | Classificação |
|---|---|---|
| Apigee client | `src/lib/apigee.ts` + test | READY_KEEP |
| Apps service | `src/lib/appsService.ts` + test | READY_KEEP |
| Catalog service | `src/lib/catalogService.ts` + test | READY_KEEP |
| Products service | `src/lib/productsService.ts` + test | READY_KEEP |
| Profile service | `src/lib/profileService.ts` + test | READY_KEEP |
| Workspace service | `src/lib/workspaceService.ts` + test | READY_KEEP |
| BFF apps routes (CRUD + credentials + revoke) | `src/app/api/portal/apps/**` | READY_IMPROVE_OPTIONAL (sem route tests) |
| BFF catalog routes | `src/app/api/portal/catalog/**` | READY_IMPROVE_OPTIONAL (sem route tests) |
| BFF products route | `src/app/api/portal/products/route.ts` | READY_IMPROVE_OPTIONAL |
| BFF profile route | `src/app/api/portal/profile/route.ts` | READY_IMPROVE_OPTIONAL |
| BFF workspace route | `src/app/api/portal/workspace/route.ts` | READY_IMPROVE_OPTIONAL |
| Credential rotate (semantic) | — | MISSING_IMPLEMENT (criar `POST /credentials/rotate` ou rebatizar existente) |
| Products request/remove from app | — | MISSING_IMPLEMENT |

---

## E. Admin (não-users)

| Item | Path | Classificação |
|---|---|---|
| Admin overview route | `src/app/api/portal/admin/overview/route.ts` | READY_IMPROVE_OPTIONAL (route test?) |
| Admin catalog routes | `src/app/api/portal/admin/catalog/*` | READY_IMPROVE_OPTIONAL |
| Admin partner-access route | `src/app/api/portal/admin/partner-access/route.ts` | READY_IMPROVE_OPTIONAL |
| Admin page | `src/app/admin/page.tsx` + test | READY_KEEP |
| Admin catalog page | `src/app/admin/catalog/page.tsx` + test | READY_KEEP |
| Admin partner-access page | `src/app/admin/partner-access/page.tsx` + test | READY_KEEP |
| Admin service | `src/lib/adminService.ts` + test | READY_KEEP |

---

## F. Frontend páginas

| Página | Path | Classificação |
|---|---|---|
| Home | `app/page.tsx` + test | READY_KEEP |
| Dynamic [slug] | `app/[slug]/page.tsx` + test | READY_KEEP |
| Dashboard | `app/dashboard/page.tsx` + test | READY_KEEP |
| APIs catalog | `app/apis/page.tsx` + test | READY_KEEP |
| Apps + [app] | `app/apps/**` + tests | READY_KEEP |
| Products | `app/products/page.tsx` + test | READY_KEEP |
| Profile | `app/profile/page.tsx` + test | READY_KEEP |
| Signin | `app/signin/page.tsx` + test | READY_KEEP |
| Signup | `app/signup/page.tsx` + test | READY_KEEP |
| Forgot-password | `app/forgot-password/page.tsx` + test | READY_KEEP |
| Verify-email | `app/verify-email/page.tsx` | READY_IMPROVE_OPTIONAL (test ausente) |
| FAQ | `app/faq/page.tsx` + test | READY_KEEP |
| Blog | `app/blog/**` + test | READY_KEEP |
| Contact | `app/contact/page.tsx` + test | READY_KEEP |
| Docs | `app/docs/page.tsx` | PARTIAL_COMPLETE (Swagger/Redoc integration?) |
| Admin (sub-pages) | ver seção E | mix READY_KEEP / BUG_FIX |

---

## G. Infraestrutura / cross-cutting

| Item | Path | Classificação |
|---|---|---|
| proxy.ts (CSRF Origin check) | `src/proxy.ts` + test | READY_KEEP |
| env Zod schema | `src/lib/env.ts` + test | READY_IMPROVE_OPTIONAL (LOGIC-17: tornar NEXTAUTH_URL required em prod) |
| auditLog | `src/lib/auditLog.ts` + test | READY_KEEP |
| logRedact | `src/lib/logRedact.ts` + test | READY_KEEP |
| logger | `src/lib/logger.ts` | READY_KEEP |
| responseHeaders + jsonHeaders | `src/lib/responseHeaders.ts` + test | READY_KEEP |
| httpGuards (body size) | `src/lib/httpGuards.ts` + test | READY_KEEP |
| upstreamError | `src/lib/upstreamError.ts` + test | READY_KEEP |
| validators | `src/lib/validators.ts` + test | READY_KEEP |
| bffClient (SSR fetch) | `src/lib/bffClient.ts` + test | READY_KEEP |
| safeImport | `src/lib/safeImport.ts` + test | READY_KEEP |
| constants + routePaths | `src/lib/constants.ts` + `routePaths.ts` | READY_KEEP |
| Mailer (Nodemailer + InMemory) | `src/lib/mailer/**` + tests | READY_KEEP |
| Sandbox (try-it w/ SSRF guard) | `src/lib/sandbox/**` + tests | READY_KEEP |
| Partner access | `src/lib/partnerAccess/**` + tests | READY_KEEP |
| Content loader (MDX) | `src/lib/content/` | READY_KEEP |
| Drupal interop legacy | `src/lib/drupal.ts` + test | DEPRECATED_REMOVE_OR_IGNORE (a confirmar — pode ser bridging dead code) |
| Health route | `src/app/api/health/route.ts` + test | READY_KEEP |
| Instrumentation hook | `instrumentation.ts` | READY_IMPROVE_OPTIONAL (Phase 8 observability) |

---

## H. UI components / design system

| Item | Path | Classificação |
|---|---|---|
| EnterpriseSidebar | `components/EnterpriseSidebar.tsx` + test | READY_KEEP |
| RequireAccess | `components/RequireAccess.tsx` + test | READY_KEEP |
| Skeleton | `components/Skeleton.tsx` | READY_KEEP |
| PrimaryNavLink | `components/PrimaryNavLink.tsx` | READY_KEEP |
| globals.css design system | `app/globals.css` | READY_IMPROVE_OPTIONAL (LOGIC-19: faltam `.admin-users-grid`, `.admin-user-card`, `.badge-pending`) |
| Layout | `app/layout.tsx` | READY_KEEP |
| MDX components | `mdx-components.tsx` | READY_KEEP |

---

## I. Deploy / Ops

| Item | Path | Classificação |
|---|---|---|
| systemd devportal-next | `deploy/systemd/devportal-next.service` | READY_KEEP (validar Phase 9) |
| systemd cloud-sql-proxy | `deploy/systemd/cloud-sql-proxy.service` | READY_KEEP |
| Nginx config | `deploy/nginx/devportal-next.conf` | READY_KEEP |
| Migration SQL | `deploy/migrations/0001_auth_tokens.sql` | READY_KEEP |
| Deploy scripts | `deploy/scripts/*.sh` | READY_IMPROVE_OPTIONAL (revisar Phase 9) |
| README deploy | `deploy/README.md` | READY_KEEP |

---

## J. Tests

| Item | Tipo | Classificação |
|---|---|---|
| Vitest config | `vitest.config.ts` + `vitest.setup.ts` | READY_KEEP |
| Playwright config | `playwright.config.ts` | READY_KEEP |
| E2E smoke | `e2e/smoke.spec.ts` | READY_KEEP |
| E2E a11y | `e2e/a11y.spec.ts` | READY_KEEP |
| E2E no-sso-leak | `e2e/no-sso-leak.spec.ts` | READY_KEEP |
| Guardrail no-sso-leak | `src/__no-sso-leak.test.ts` | READY_KEEP |
| BFF route tests | (5 existem) | PARTIAL_COMPLETE — 14 BFF routes sem test próprio |
| Admin users page test | — | MISSING_IMPLEMENT (SubTask 4 gap) |
| Verify-email page test | — | MISSING_IMPLEMENT |

---

## K. Configs / artefatos top-level

| Item | Path | Classificação |
|---|---|---|
| package.json | `package.json` (modified) | READY_KEEP |
| tsconfig | `tsconfig.json` (modified) | READY_KEEP |
| ESLint config | `eslint.config.mjs` (modified) | READY_KEEP |
| Next config | `next.config.ts` (modified) | READY_KEEP |
| .env.example | (untracked) | READY_KEEP (validar Phase 9) |
| .nvmrc | (untracked) | READY_KEEP |
| .editorconfig | (untracked) | READY_KEEP |
| .dockerignore | (untracked) | DEPRECATED_REMOVE_OR_IGNORE — viola regra 0.2 |
| AGENTS.md | `AGENTS.md` (modified, 51KB) | READY_KEEP |
| README.md | (modified, 32KB) | READY_KEEP |
| CLAUDE.md | (modified, 11 bytes — placeholder) | READY_IMPROVE_OPTIONAL (popular) |

---

## L. Resumo final

- **READY_KEEP** (não tocar): ~95 items
- **READY_IMPROVE_OPTIONAL**: ~12 items
- **PARTIAL_COMPLETE**: 4 items
- **BUG_FIX**: 5 (SubTask 4 HIGH) + 20 (SubTask 4 MED/LOW) — preservar a estrutura, patches mínimos
- **MISSING_IMPLEMENT**: ~11 endpoints + 2 tests + Swagger/Redoc integration
- **DEPRECATED_REMOVE_OR_IGNORE**: 2 (`.dockerignore`, `lib/drupal.ts` a confirmar)

**Princípio de operação**: para tudo em READY_KEEP, **executar `npm test` para validação e seguir adiante sem alterações**. Apenas BUG_FIX e MISSING_IMPLEMENT (em sua fase apropriada) recebem código novo.
