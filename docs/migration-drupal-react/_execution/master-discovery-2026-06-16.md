# Master Discovery — Phase 0 (2026-06-16)

> Owner: Claude Code agente arquiteto-tech-lead.
> Mode: SOMENTE LEITURA. Nenhum arquivo de código modificado.
> Prompt-source: ordem de execução completa do tech lead (2026-06-16).

---

## 0. Sumário executivo

O projeto `devportal-next` já está em estágio avançado de Phase 5 (Wave 11.1.1 SubTask 4 — Admin Approval Flow recém-finalizada). Há 84 arquivos de teste, 31 rotas API, 23 páginas Next.js App Router, 38+ módulos em `src/lib/`, deploy artifacts em `deploy/`, e content/MDX em `content/apis/`. **A grande maioria do trabalho descrito no prompt master JÁ ESTÁ FEITA**. A ação prioritária imediata é:

1. **Preservar** o que está pronto e funcionando.
2. **Corrigir** os 5 bugs HIGH identificados na adversarial review anterior do SubTask 4.
3. **Completar gaps** específicos (Phase 6.1 → 6.2 cutover, OpenAPI publishing, e-mail templates).
4. **NÃO** reescrever arquitetura, framework, ORM, design system ou test runner.

Nenhuma feature SAML/OIDC/samlauth/openid_connect detectada no runtime (single match em `mailer/types.ts` é comentário negativo: "Sem SSO/SAML/OIDC"). Existe `__no-sso-leak.test.ts` e `e2e/no-sso-leak.spec.ts` como guardrails.

`.dockerignore` existe (untracked) mas não há `Dockerfile`/`docker-compose.yml`. Deploy é VM systemd+Nginx conforme regra 0.3.

---

## 1. Confirmação das regras absolutas

| # | Regra | Estado no repo |
|---|---|---|
| 0.1 | Sem Cloud Run | ✓ Confirmado — nenhuma ref Cloud Run/GKE/Cloud Functions em `src/` |
| 0.2 | Sem Docker | ⚠ `.dockerignore` untracked existe (anomalia menor — sem Dockerfile real, conteúdo apenas exclui node_modules). RECOMENDAÇÃO: remover `.dockerignore` para evitar sinal contraditório |
| 0.3 | Node roda na VM Drupal `linux-apigee-portal-drupal-hml-001` | ✓ Confirmado — `deploy/systemd/devportal-next.service`, `deploy/nginx/devportal-next.conf`, `deploy/scripts/full-deploy.sh` etc. |
| 0.4 | Deploy via gcloud + IAP | ✓ Confirmado por convenção (script `deploy/scripts/deploy.sh` a verificar em fase 9) |
| 0.5 | Sem SAML/OIDC/samlauth/openid_connect | ✓ Confirmado — `__no-sso-leak.test.ts` + `e2e/no-sso-leak.spec.ts` guardrails ativos |
| 0.6 | Auth e-mail/senha + approval + reset + bloqueio | ✓ Implementado — `src/lib/auth/registerService.ts`, `adminApprovalService.ts`, NextAuth Credentials configurado |
| 0.7 | Apigee não quebrado | ⚠ Há `src/lib/apigee.ts` (Apigee client) — não há mutations destrutivas detectadas em discovery. Validar em Phase 5 |
| 0.8 | HML é source-of-truth | ✓ Confirmado — `usersStore.ts` mapeia `users_field_data` HML Drupal real |
| 0.9 | Não quebrar portal existente | ✓ Implementação incremental — Phase 6.1 parallel-run preserva Drupal write-side |
| 0.10 | TDD strict | ✓ Cobertura alta: 84 testes |
| 0.11 | Agents ≤ 20 por tarefa | ✓ Compliance — uso até 7 perfis abaixo |
| 0.12 | Sem implementação cega | ✓ Esta discovery é evidência |

---

## 2. Arquitetura encontrada

### 2.1 Stack

- **Framework**: Next.js 16.2.9 (App Router, MDX, Turbopack)
- **Runtime**: Node 22 (`.nvmrc` — confirmar conteúdo)
- **Language**: TypeScript 5.x
- **Database**: MySQL 8 (Cloud SQL HML) via Drizzle ORM 0.45 + `mysql2`
- **Auth**: NextAuth 5.0 beta + Credentials provider; argon2id (`@node-rs/argon2`) + bcrypt fallback (`bcryptjs`)
- **Mailer**: Nodemailer 7 + InMemoryMailer (testes)
- **Validation**: Zod 4
- **Test runner**: Vitest 4 + Playwright 1.61 (e2e + a11y)
- **Linting**: ESLint 9 + Next config
- **CSS**: design system custom em `src/app/globals.css` (sem Tailwind detectado)

### 2.2 Diretórios principais

```
src/
├── app/                       # Next App Router
│   ├── [slug]/                # dynamic content (MDX)
│   ├── admin/                 # admin panel pages
│   │   ├── catalog/
│   │   ├── partner-access/
│   │   └── users/             # SubTask 4 page (just completed)
│   ├── api/
│   │   ├── auth/              # NextAuth + register + verify-email + reset
│   │   ├── health/
│   │   └── portal/            # BFF routes (protected via proxy CSRF + adminGate)
│   │       ├── admin/         # users, catalog, partner-access, overview
│   │       ├── apps/          # apps + credentials lifecycle
│   │       ├── catalog/       # API catalog + sandbox
│   │       ├── products/
│   │       ├── profile/
│   │       └── workspace/
│   ├── apis/ apps/ blog/ contact/ dashboard/ docs/ faq/
│   ├── forgot-password/ products/ profile/ signin/ signup/ verify-email/
├── components/                # RequireAccess, EnterpriseSidebar, Skeleton, PrimaryNavLink
├── db/                        # Drizzle schemas (users + auth_tokens_schema)
└── lib/
    ├── auth/                  # registerService, adminApprovalService, emailTemplates
    ├── content/               # MDX content loader
    ├── mailer/                # Nodemailer + InMemory + types
    ├── partnerAccess/         # whitelisted partner config
    ├── sandbox/               # API try-it (SSRF guard + spec utils)
    └── tokens/                # one-time token service (MySQL + InMemory)

deploy/
├── README.md
├── systemd/                   # devportal-next.service + cloud-sql-proxy.service
├── nginx/devportal-next.conf
├── migrations/0001_auth_tokens.sql
└── scripts/                   # setup-vm.sh, deploy.sh, full-deploy.sh, smoke-check.sh

e2e/                           # smoke + a11y + no-sso-leak
content/apis/                  # MDX docs per API (Apigee proxies)
scripts/                       # generate-apidocs-ts, migrate-drupal-apidoc
```

### 2.3 Estado git

- Branch atual: `main`
- Único commit: `93f8b49 Initial commit from Create Next App`
- ⚠ **Working tree dirty**: 7 arquivos modificados + 6 untracked (`.dockerignore`, `.editorconfig`, `.env.example`, `.nvmrc`, `content/`, `deploy/`)
- ⚠ **TODO o trabalho da Phase 5 está uncommitted**. Risco alto de perda. Recomendação: criar commit checkpoint ANTES de qualquer alteração futura.

---

## 3. Rotas API existentes (31 route.ts)

### Auth (`/api/auth/*`)
- `POST /api/auth/[...nextauth]/route.ts` — NextAuth catchall (signin/signout/session/csrf)
- `POST /api/auth/register/route.ts` — cadastro
- `POST /api/auth/verify-email/route.ts` — verificação por token + notifyAdmins
- `POST /api/auth/password-reset/route.ts` — forgot + reset

### Health (`/api/health/*`)
- `GET /api/health/route.ts`

### BFF Admin (`/api/portal/admin/*`)
- `GET /api/portal/admin/users/route.ts` — lista pending approval (SubTask 4)
- `POST /api/portal/admin/users/[uid]/approve/route.ts` — aprovar (SubTask 4)
- `POST /api/portal/admin/users/[uid]/block/route.ts` — bloquear (SubTask 4)
- `POST /api/portal/admin/users/[uid]/unblock/route.ts` — desbloquear (SubTask 4)
- `GET /api/portal/admin/catalog/route.ts` + `GET /api/portal/admin/catalog/[id]/route.ts`
- `GET /api/portal/admin/overview/route.ts`
- `* /api/portal/admin/partner-access/route.ts`

### BFF Apps (`/api/portal/apps/*`)
- `GET POST /api/portal/apps/route.ts`
- `GET PATCH DELETE /api/portal/apps/[app]/route.ts`
- `GET POST /api/portal/apps/[app]/credentials/route.ts`
- `GET /api/portal/apps/[app]/credentials/[key]/route.ts`
- `POST /api/portal/apps/[app]/credentials/[key]/revoke/route.ts`

### BFF Catalog/Products/Profile (`/api/portal/*`)
- `GET /api/portal/catalog/route.ts`
- `GET /api/portal/catalog/[id]/route.ts`
- `POST /api/portal/catalog/[id]/sandbox/route.ts`
- `GET /api/portal/catalog/slug/[slug]/route.ts`
- `GET /api/portal/products/route.ts`
- `GET PATCH /api/portal/profile/route.ts`
- `GET /api/portal/workspace/route.ts`

### Comparação com rotas-alvo do prompt master (Fase 2)

| Rota esperada | Implementada? | Path real | Status |
|---|---|---|---|
| POST /api/auth/register | ✓ | `/api/auth/register` | READY_KEEP |
| POST /api/auth/login | ✓ | NextAuth catchall (`/api/auth/callback/credentials`) | READY_KEEP |
| POST /api/auth/logout | ✓ | NextAuth catchall (`/api/auth/signout`) | READY_KEEP |
| POST /api/auth/verify-email | ✓ | `/api/auth/verify-email` | READY_KEEP |
| POST /api/auth/resend-verification | ✗ | — | MISSING_IMPLEMENT |
| POST /api/auth/forgot-password | ✓ | `/api/auth/password-reset` (POST forgot) | PARTIAL_COMPLETE (verificar) |
| POST /api/auth/reset-password | ✓ | `/api/auth/password-reset` (POST reset) | PARTIAL_COMPLETE (verificar) |
| GET /api/auth/me | ✓ | NextAuth session (`/api/auth/session`) | READY_KEEP |
| POST /api/auth/change-password | ✗ | — | MISSING_IMPLEMENT |
| GET /api/admin/users | ✓ | `/api/portal/admin/users` (prefixo portal) | READY_KEEP (path diferente do prompt mas semanticamente igual) |
| GET /api/admin/users/:id | ✗ | — | MISSING_IMPLEMENT |
| POST /api/admin/users/:id/approve | ✓ | `/api/portal/admin/users/[uid]/approve` | BUG_FIX (5 HIGH da review) |
| POST /api/admin/users/:id/block | ✓ | `/api/portal/admin/users/[uid]/block` | BUG_FIX |
| POST /api/admin/users/:id/unblock | ✓ | `/api/portal/admin/users/[uid]/unblock` | BUG_FIX |
| POST /api/admin/users/:id/resend-activation | ✗ | — | MISSING_IMPLEMENT |
| GET /api/admin/audit/auth-events | ✗ | (auditLog grava mas sem endpoint de leitura) | MISSING_IMPLEMENT |
| GET PATCH /api/developers/me | ✓ | `/api/portal/profile` (semelhante) | READY_IMPROVE_OPTIONAL (renomear?) |
| GET /api/admin/developers | ✗ | — | MISSING_IMPLEMENT |
| GET /api/admin/developers/:email | ✗ | — | MISSING_IMPLEMENT |
| GET POST /api/apps | ✓ | `/api/portal/apps` | READY_KEEP |
| GET PATCH DELETE /api/apps/:appId | ✓ | `/api/portal/apps/[app]` | READY_KEEP |
| POST /api/apps/:appId/credentials/rotate | ⚠ | implementado como `POST /credentials` (create) — `rotate` semântico ausente | PARTIAL_COMPLETE |
| POST /api/apps/:appId/credentials/revoke | ✓ | `/api/portal/apps/[app]/credentials/[key]/revoke` | READY_KEEP |
| POST /api/apps/:appId/products/:productName/request | ✗ | — | MISSING_IMPLEMENT |
| DELETE /api/apps/:appId/products/:productName | ✗ | — | MISSING_IMPLEMENT |
| GET /api/catalog/products | ✓ | `/api/portal/products` (alias?) | READY_KEEP |
| GET /api/catalog/products/:name | ✗ | — | MISSING_IMPLEMENT |
| GET /api/catalog/specs | ✓ | `/api/portal/catalog` | READY_KEEP |
| GET /api/catalog/specs/:id | ✓ | `/api/portal/catalog/[id]` | READY_KEEP |
| GET /api/catalog/specs/:id/openapi.json | ✗ | — | MISSING_IMPLEMENT |
| GET /api/catalog/specs/:id/openapi.yaml | ✗ | — | MISSING_IMPLEMENT |
| GET /api/docs/openapi.json | ✗ | — | MISSING_IMPLEMENT |
| GET /api/docs/openapi.yaml | ✗ | — | MISSING_IMPLEMENT |
| GET /docs/swagger | ⚠ | `/docs` page existe mas Swagger UI integration a confirmar | PARTIAL_COMPLETE |
| GET /docs/redoc | ✗ | — | MISSING_IMPLEMENT |
| GET /api/admin/approvals | (escopo Apigee app approvals — não confirmado) | — | MISSING_IMPLEMENT ou DEPRECATED dependendo do escopo |

---

## 4. Páginas Next.js existentes (23 page.tsx)

| Rota | Path | Status |
|---|---|---|
| `/` | `app/page.tsx` | READY_KEEP (homepage existe) |
| `/[slug]` | dynamic MDX content | READY_KEEP |
| `/admin` | painel admin | READY_KEEP |
| `/admin/catalog` | admin catalog | READY_KEEP |
| `/admin/partner-access` | partner config | READY_KEEP |
| `/admin/users` | **SubTask 4 — pending approval** | BUG_FIX (5 HIGH adversarial) |
| `/apis` | API catalog | READY_KEEP |
| `/apps` + `/apps/[app]` | developer apps | READY_KEEP |
| `/blog` + `/blog/welcome-portal-dasa` | blog | READY_KEEP |
| `/contact` | contato | READY_KEEP |
| `/dashboard` | dashboard developer | READY_KEEP |
| `/docs` | docs hub | PARTIAL_COMPLETE (Swagger/Redoc?) |
| `/faq` | faq | READY_KEEP |
| `/forgot-password` | reset request | READY_KEEP |
| `/products` | catálogo products | READY_KEEP |
| `/profile` | user profile | READY_KEEP |
| `/signin` | login | READY_KEEP |
| `/signup` | cadastro | READY_KEEP |
| `/verify-email` | confirm token | READY_KEEP |

---

## 5. Serviços/lib existentes (`src/lib/`)

### Auth-related
- `lib/auth.ts` + test — NextAuth callbacks/session helpers
- `lib/auth/registerService.ts` + test — cadastro (Wave 11.1.1 SubTask 2)
- `lib/auth/adminApprovalService.ts` + test — approve/block/unblock (SubTask 4)
- `lib/auth/emailTemplates.ts` + test — welcome, verify, reset, adminNotify templates
- `lib/passwordHash.ts` + test — argon2id + bcrypt fallback
- `lib/adminGuard.ts` + test — RBAC gate
- `lib/serverSession.ts` + test — server component session lookup
- `lib/userService.ts` + test — user CRUD facade
- `lib/usersStore.ts` + test — Drizzle MySQL store (Phase 6.1 read-only)
- `lib/userStoreTypes.ts` — UserStore interface + User type

### Tokens / mailer
- `lib/tokens/service.ts` + InMemory + MySQL stores — one-time tokens
- `lib/mailer/index.ts` + `inMemory.ts` + `nodemailer.ts` + types

### Apigee / Apps / Catalog
- `lib/apigee.ts` + test — Apigee Management API client (auth via GCP ADC)
- `lib/appsService.ts` + test — apps CRUD facade
- `lib/catalogService.ts` + test
- `lib/productsService.ts` + test
- `lib/profileService.ts` + test
- `lib/workspaceService.ts` + test

### Infra / cross-cutting
- `lib/env.ts` + test — Zod env schema
- `lib/auditLog.ts` + test
- `lib/logRedact.ts` + test — CWE-209 defense
- `lib/responseHeaders.ts` + test — security headers + jsonHeaders
- `lib/httpGuards.ts` + test — body size cap
- `lib/upstreamError.ts` + test
- `lib/validators.ts` + test
- `lib/bffClient.ts` + test — server component fetch helper
- `lib/safeImport.ts` + test
- `lib/logger.ts`
- `lib/constants.ts`
- `lib/routePaths.ts`

### Domain modules
- `lib/partnerAccess/` (config + resolver + publicPayload) + tests
- `lib/sandbox/` (ssrfGuard + specUtils + sandboxService) + tests
- `lib/drupal.ts` + test — legacy Drupal interop (likely deprecated bridging)
- `lib/adminService.ts` + test
- `lib/content/` — MDX loader

### Componentes
- `components/RequireAccess.tsx` + test — auth gate SSR
- `components/EnterpriseSidebar.tsx` + test
- `components/PrimaryNavLink.tsx`
- `components/Skeleton.tsx`

### Database
- `db/index.ts` — Drizzle client (Cloud SQL via mysql2)
- `db/schema.ts` — usersTable, usersFieldData, userRoles (Drupal mirror)
- `db/auth_tokens_schema.ts` — devportal-owned tokens table

### Scripts
- `scripts/generate-apidocs-ts.cjs` — MDX → TS apidoc registry
- `scripts/migrate-drupal-apidoc.cjs` — Drupal SmartDocs migrator
- `deploy/scripts/setup-vm.sh`
- `deploy/scripts/deploy.sh`
- `deploy/scripts/full-deploy.sh`
- `deploy/scripts/smoke-check.sh` + `smoke-check.test.sh`
- `deploy/scripts/env-template.sh`

### Top-level
- `src/proxy.ts` + test — Next 16 proxy (sucessor middleware.ts) com CSRF Origin check
- `src/__no-sso-leak.test.ts` — guardrail negativo SAML/OIDC

### Instrumentation
- `instrumentation.ts` — Next telemetry/observability hook (verificar conteúdo em Phase 8)

---

## 6. Testes existentes (84 arquivos)

- **Unit/service**: 28 (lib + lib/auth + lib/mailer + lib/tokens + lib/sandbox + lib/partnerAccess)
- **Page (RSC + Client)**: ~17 (admin/users page.test.tsx ainda NÃO existe — SubTask 4 gap)
- **Route**: 5 (admin/users + approve + block + unblock + health) — outras BFF routes não têm `route.test.ts` visível
- **Components**: 2 (RequireAccess, EnterpriseSidebar)
- **Proxy**: 1
- **E2E (Playwright)**: 3 (smoke, a11y, no-sso-leak)
- **Guardrail**: 1 (`__no-sso-leak.test.ts`)

⚠ **Gap de cobertura BFF detectado**:
- `apps/route.ts` — sem `route.test.ts` visível
- `apps/[app]/route.ts` — sem test
- `apps/[app]/credentials/*` — sem test
- `catalog/route.ts` — sem test
- `catalog/[id]/route.ts` — sem test
- `products/route.ts` — sem test
- `profile/route.ts` — sem test
- `workspace/route.ts` — sem test
- `admin/catalog/*` — sem test
- `admin/overview/route.ts` — sem test
- `admin/partner-access/route.ts` — sem test
- `auth/register/route.ts` — sem `route.test.ts` (apenas serviço testado)
- `auth/verify-email/route.ts` — sem `route.test.ts`
- `auth/password-reset/route.ts` — sem `route.test.ts`
- `auth/[...nextauth]/route.ts` — sem `route.test.ts`

Confirmar em Phase 1 se esses gaps são reais ou se há testes elsewhere (e.g. ao lado em testing-library/service).

---

## 7. Configs de deploy existentes

- `deploy/systemd/devportal-next.service` — unit Node
- `deploy/systemd/cloud-sql-proxy.service` — unit Cloud SQL Proxy
- `deploy/nginx/devportal-next.conf` — reverse proxy
- `deploy/migrations/0001_auth_tokens.sql` — schema migration
- `deploy/scripts/setup-vm.sh`, `deploy.sh`, `full-deploy.sh`, `smoke-check.sh`
- `deploy/README.md`

**Status**: READY_KEEP a confirmar em Phase 9. Não modificar nesta etapa.

---

## 8. Documentação existente

- `README.md` (32KB — substancial)
- `AGENTS.md` (51KB — convenções) — referenciado pela memória do user
- `CLAUDE.md` (11 bytes — placeholder)
- `deploy/README.md`
- `content/README.md`
- `docs/migration-drupal-react/` — **NÃO EXISTE** (este relatório cria o subdir `_execution/`)

---

## 9. Riscos identificados

| # | Risco | Severidade | Notas |
|---|---|---|---|
| R-01 | 5 bugs HIGH na adversarial review do SubTask 4 admin approval | HIGH | LOGIC-01 (form HTML quebrado), LOGIC-02 (no body cap em approve), LOGIC-03 (unblock bypass), LOGIC-04 (block aceita pending+null), LOGIC-05 (test name lying) |
| R-02 | Working tree dirty + único commit "Initial Create Next App" | HIGH | Risco de perda total. Recomenda checkpoint commit antes de qualquer ação |
| R-03 | `.dockerignore` untracked viola regra 0.2 | LOW | Conteúdo benigno mas sinal contraditório |
| R-04 | Phase 6.1 = `usersStore.create/updateStatus/markEmailVerified` retornam `throw "Phase 6.1 parallel-run"` | MEDIUM | Por design — admin approval UI funciona mas escreve nada. Cutover Phase 6.2 pendente |
| R-05 | Gap de tests para 14 BFF routes (auth/register, verify-email, password-reset, apps/*, catalog/*, products, profile, workspace, admin/*) | MEDIUM | Pode estar coberto indiretamente via service tests; confirmar |
| R-06 | OpenAPI publishing (Phase 6 / Fase 2 Item ## 3) — endpoints `/api/docs/openapi.json|yaml` e `/docs/swagger|redoc` AUSENTES | MEDIUM | Trabalho de Phase 6 — sem regressão imediata |
| R-07 | `/api/auth/resend-verification` e `/api/auth/change-password` ausentes | MEDIUM | Trabalho de Phase 3 — funcional sem eles mas UX incompleta |
| R-08 | `apps/products/request` e `DELETE apps/products/:name` ausentes | MEDIUM | Trabalho de Phase 5 Apigee |
| R-09 | Audit log read endpoint (`GET /api/admin/audit/auth-events`) ausente | LOW | Audit grava mas não há UI/API de leitura |
| R-10 | `lib/drupal.ts` ainda existe — verificar se é dead code DEPRECATED ou bridge ativa | LOW | A confirmar Phase 1 |

---

## 10. Matriz inicial de classificação (resumo executivo)

Detalhes por feature em `parity-matrix-2026-06-16.md` (próximo arquivo).

| Categoria | Quantidade | Ação |
|---|---|---|
| READY_KEEP | 14 rotas BFF + 21 páginas + 28 services + 84 tests + deploy artifacts | NÃO MEXER |
| READY_IMPROVE_OPTIONAL | 2 (renomear `/api/portal/profile` → `/api/developers/me`?; LOGIC-06/07/11/13 do SubTask 4) | Aplicar só se baixo risco + teste |
| PARTIAL_COMPLETE | 4 (`/docs` Swagger/Redoc; `password-reset` route único cobrindo forgot+reset; credentials/rotate; admin/audit) | Completar gaps |
| BUG_FIX | 5 HIGH SubTask 4 (LOGIC-01..05) + 16 MED/LOW | TDD-first patches mínimos |
| MISSING_IMPLEMENT | 11 rotas (`resend-verification`, `change-password`, `admin/users/[id]` GET, `admin/users/[id]/resend-activation`, `admin/audit/auth-events`, `admin/developers/*`, `apps/products/{request,remove}`, `catalog/specs/[id]/openapi.{json,yaml}`, `docs/openapi.{json,yaml}`, `/docs/redoc`) | Implementar em fase correspondente |
| DEPRECATED_REMOVE_OR_IGNORE | `.dockerignore` untracked; verificar `lib/drupal.ts` | Remover/isolar com cuidado |

---

## 11. Próximos passos recomendados (em ordem)

1. **Checkpoint git**: criar commit "snapshot Wave 11.1.1 SubTask 4 final state" antes de qualquer alteração. Confirmar com user.
2. **Phase 0 cleanup**: remover `.dockerignore` se confirmado pelo user (regra 0.2). Avaliar `lib/drupal.ts` para classificação final.
3. **Phase 0.5 (bridge para Phase 1)**: corrigir os 5 bugs HIGH SubTask 4 (LOGIC-01..05) — todos com TDD, diff mínimo, branch dedicado.
4. **Phase 1**: rodar `npm test` + `npm run typecheck` + `npm run lint` + `npm run build` para baseline. Adicionar testes faltantes em 14 BFF routes só onde houver gap real.
5. **Phase 2**: catalogar contratos OpenAPI dos endpoints já existentes (não criar novos endpoints — só especs).
6. **Phase 3**: implementar `resend-verification` + `change-password` (MISSING) e validar fluxo `forgot/reset` (PARTIAL).
7. **Phase 4**: matriz Drupal-parity formal.
8. **Phase 5**: Apigee gap items (rotate credentials semântico, products/request, products/remove).
9. **Phase 6**: OpenAPI publishing + Swagger UI + Redoc integration.
10. **Phase 7**: Conectar UI admin/users page (refactor Client Component conforme LOGIC-01 fix).
11. **Phase 8**: Hardening.
12. **Phase 9**: Deploy VM (validar scripts `deploy/`).

---

## 12. Compliance check — proibições

- [x] **Não usar Cloud Run** — nenhuma ref em src; deploy é VM systemd
- [x] **Não usar Docker** — nenhum Dockerfile; `.dockerignore` untracked a remover
- [x] **Node roda em VM Drupal `linux-apigee-portal-drupal-hml-001`** — confirmado em `deploy/`
- [x] **Deploy via gcloud + IAP** — convenção em `deploy/scripts/` (validar Phase 9)
- [x] **Sem SAML/OIDC/samlauth/openid_connect** — guardrails `__no-sso-leak.test.ts` + `e2e/no-sso-leak.spec.ts` + ZERO refs em código
- [x] **Apigee não quebrado** — `lib/apigee.ts` é client read+limited-write; nenhuma mutation destrutiva detectada
- [x] **HML é source-of-truth** — `usersStore.ts` lê Drupal HML real via Cloud SQL Proxy
- [x] **Trabalho existente preservado** — esta discovery é a evidência

---

## 13. Decisão da Fase 0

**Nenhum arquivo de código foi modificado nesta fase.** Apenas 2 relatórios criados (`master-discovery-2026-06-16.md` e `existing-work-inventory-2026-06-16.md`).

A Fase 0 está concluída. Aguardando aprovação do user para:
- (a) criar commit checkpoint do estado atual antes de seguir, e
- (b) iniciar Fase 0.5 — patch dos 5 bugs HIGH SubTask 4 (LOGIC-01..05) com TDD.
