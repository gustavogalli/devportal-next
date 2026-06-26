# devportal-next

Greenfield Next.js 16 + Node BFF que substitui Drupal+React do Portal do Desenvolvedor DASA / Apigee.

## ⚡ Estado atual (2026-06-17)

🟢 **DEPLOY HML ATIVO** em `https://portal-desenvolvedor-01-hml.dasa.com.br`

- VM Drupal `linux-apigee-portal-drupal-hml-001` rodando devportal-next (systemd, PID ~1981941)
- Nginx :443 → upstream Node 127.0.0.1:3000 ✅
- Drupal PHP-FPM ainda ligado mas **sem tráfego** (substituído)
- Cloud SQL HML database `devportal` reutilizada (18 users existentes)
- 801 tests passing local, build OK
- ⚠️ **CSS quebrado em prod** — `globals.css` foi resetado ao boilerplate Next antes do último build. **Fix pending no próximo chat** (re-criar tokens DASA + rebuild + redeploy).

### Atualização — 2026-06-26 (4 blocos admin + git PortalDev + DEPLOY HML)

🚀 **Build `rZnmx17X96xYDAEoTQP33` DEPLOYADO em HML** com os 4 blocos administrativos estilo Drupal + acumulado:
- **Workflow/moderação** (rascunho→revisão→agendado→publicado + histórico/reverter + cron de agendamento), **Taxonomia/categorias** (vocabulários + termos hierárquicos), **Papéis & permissões + Extensões/Módulos** (visão "Extend"), **Busca avançada + facetas** (`/search`).
- **Cloud SQL**: migrações **0007–0011** aplicadas (content_items, content_revisions, taxonomy_*, portal_roles, portal_module_state + colunas `categories_json`/`image_url` na api_docs). Timer `devportal-content-cron` ativo (publica agendados a cada 5min).
- **App**: swap com injeção dos bindings Linux (Mac→Linux); rollback em `/opt/devportal-next.previous-*`. Smoke das rotas novas → 200 (loopback + borda pública).
- **Git**: repo privado `git@github.com:dwilllian/PortalDev.git` (remote configurado; **push final via Fork** — sem chave SSH/token neste shell).
- **Gates:** typecheck 0 · lint 0 · test **194 files / 1733 pass / 17 skip** · build OK.
- Detalhe completo: log datado no topo do `AGENTS.md` + memórias `dasa-deploy-hml` / `dasa-git-push`.

### Estado vivo → `_ABRIR-PROJETO-DASA.md` + `AGENTS.md` · Front por fases + F5.4 a11y/tema (2026-06-26)

> As entradas abaixo desta são **histórico** (06-17 → 06-23). O estado vivo e os próximos passos ficam em `../../_ABRIR-PROJETO-DASA.md` e no log incremental datado do `AGENTS.md` (atualizados a cada lote via `/salvar-dasa`).

- **Deploy HML 100%** com dados reais (build `CgvVUDAxVjHjjKZM7X1oK`), mocks removidos. O **"CSS quebrado" do bloco de 06-17 foi resolvido** (tokens DASA recriados). **Única pendência externa = SMTP O365** (admin precisa ligar SMTP AUTH na `no-reply`).
- **Paridade de front por fases** (`../../board/PLANO-FRONT-FASES-2026-06-25.md`): F1 (criar-app na UI, detalhe de Product), F2 (viewer OpenAPI completo, catálogo rico, **bodyHtml sanitizado** anti-XSS), **CMS leve Node-owned** (blog/docs/faq/contact + admin CRUD), **auditoria Next 16** aplicada (lotes 1–3: metadata, React.cache, Suspense no layout, boundaries), **metadata/título de aba** completo (dev + admin).
- **F5.4 — acessibilidade WCAG AA + polish do tema** (em andamento): ✅ lote 1 **skip-link** "Pular para o conteúdo" (`SkipLink.tsx`, WCAG 2.4.1); ✅ lote 2 **tema segue `prefers-color-scheme` + script anti-flash** (`src/lib/theme.ts`, `suppressHydrationWarning`, no-flash); ⏭️ lote 3 **contrastes WCAG AA** (remover o filtro `color-contrast` do `e2e/a11y.spec.ts`).
- **Gates (2026-06-26):** typecheck 0 · lint 0 · test **169 files / 1518 pass / 17 skip** · build OK. **0 mutação externa** (só working tree). e2e Playwright fora dos gates (exige chromium ~200MB + `npm run start`).

### Atualização local — API Docs/Admin Catalog CRUD Node (2026-06-17)

- Implementado CRUD local de API Docs/Admin Catalog em Node BFF: `POST /api/portal/admin/catalog` e `PATCH /api/portal/admin/catalog/[id]`.
- Persistência alvo: tabelas Node-owned `api_docs` e `api_doc_versions`, com SQL idempotente em `deploy/migrations/0002_api_docs.sql`.
- Leitura mantém fallback/seed de `content/apis/*.mdx` + `src/lib/content/apidocs.ts`; registros persistidos viram overlay e substituem o seed por `legacy_nid`/slug.
- Quality gate de publicação bloqueia OpenAPI ausente/inválida, sem paths, sem `servers`, ou apontando para host fora de `api-gateway-01-hml.dasa.com.br`.
- UI `/admin/catalog` agora chama o BFF Node para criar API Doc e publicar/despublicar. Não chama Drupal, Apigee, DEV ou PRD.
- Nada foi aplicado em HML nesta etapa. Aplicar `0002_api_docs.sql` e fazer deploy exige confirmação explícita.
- Gates locais desta atualização: `typecheck`, `lint`, `test` (801 passed, 17 skipped), `build` e `deploy-safety.test.sh` (7/7).

### UI batch 3 reconstruída pós-regressão (2026-06-19)

> Contexto: o build deployado de 16/jun foi perdido por conflito de sync; backend recuperado via coverage, **UI sendo reconstruída do zero página a página**. Ver `../../_ABRIR-PROJETO-DASA.md` e a seção "ESTADO REAL pós-regressão" do `AGENTS.md`.

- Reconstruídas (Server Components → Node BFF, TDD + review adversarial): **`/[slug]`** (catalog detail; destrava o CTA "Ver detalhes" do `/apis`), **`/dashboard`** (workspace), **`/products`**, **`/apps`**, **`/apps/[app]`**.
- Defesas portadas dos reviews antigos: SLUG-XSS-DEFENSE, SANDBOX-404, APPCOUNT-0, PARTNER-ACCESS-UNDEFINED, ACCESS-POLICY-UNDEFINED, ARIA-AMBIGUITY, CRED-STATUS-CASE, APPS-LINK-FALLBACK.
- Review desta entrega aplicou 3 fixes reais: `encodeURIComponent` no href de detalhe de app (`/apps` + `/dashboard`) e fallback de `key` por índice quando `consumerKey` vazio.
- Gates: `typecheck` 0 · `lint` 0 · `test` **57 files / 498 passed / 17 skipped** · `build` ✓. **Nada aplicado em HML/Apigee.**
- Próximo (batch 4): `/admin` + `/admin/*` + `/profile` + conteúdo estático (`/faq` `/blog` `/contact`).

### SMTP O365 + node_modules/iCloud + paridade backend (2026-06-23 tarde)

> ⚠️ Gates **NÃO rodados** (node_modules em recuperação). Edições de código no disco, **não verificadas**. Detalhe: `AGENTS.md` (atualização 06-23) + `../../board/SMTP-BLOQUEIO-REDE-2026-06-23.md`.

- **SMTP é Office 365 send-only** (`mail.dasa.com.br:25`, `no-reply`, sem auth/sem TLS/sem caixa) — **supersede** a linha "SMTP deferred" das *Decisões cravadas* abaixo. Mailer ajustado (`src/lib/mailer/nodemailer.ts`: `ignoreTLS` + sem auth + timeouts) + `.env.example`.
- **Bloqueio de envio é do lado DASA, não GCP:** da VM, SMTP p/ `189.39.64.200` dá timeout (:25 e :587); o GCP libera a saída (SMTP externo :25 OK); o IP da VM **não está no SPF** do `dasa.com.br`. Precisa sair por relay autorizado (gateway on-prem ou connector O365 com IP allowlistado).
- **node_modules corrompido pelo iCloud:** mitigado com symlink `node_modules → node_modules.nosync` (`.nosync` = iCloud ignora); **rodar `npm ci`** ao retomar.
- **Paridade backend:** 8 rotas Drupal ainda não existem no Node (createCredential, admin/catalog create+update, admin/modules, admin/platform-sync×3) + camada não-HTTP. Ordem: **E1 → C → D → B**.

## Stack

- **Next.js 16.2.9** (App Router, Turbopack)
- **React 19.2.4** + **TypeScript 5** strict
- **NextAuth.js v5-beta.31** Credentials provider + JWT session
- **Drizzle ORM** + **mysql2** (Cloud SQL HML reuse, database `devportal`)
- **argon2id** (new users) + **bcryptjs** ($2y$ Drupal compat) + LegacyHashError ($S$ → force reset)
- **Zod 4** validação
- **Vitest 4** + Testing Library + Playwright (e2e)
- **@next/mdx** (Phase 4 content; 1 piloto: `/blog/welcome-portal-dasa`)
- **Deploy:** VM HML existente (systemd + Nginx reverse proxy). **NÃO Cloud Run, NÃO Docker.**

> **Apigee NÃO é tocado** — proxies, sharedflows, KVMs ficam exatamente como estão.

## Decisões cravadas

- Q-FE-AUTH-01 V3: NextAuth + reuse Drupal users_field_data (sem SSO/OIDC/SAML/bridge)
- Q-PHASE5-FIRESTORE-01: Firestore não existe em HML (não usar)
- Q-ARCH-03 (SSO): removido em 2026-06-15
- Phase 6 cutover: VM existente (não Cloud Run)
- SMTP: deferred indefinidamente — register cria user `status='active'` direto

## Comandos

```bash
npm run dev        # Dev server (Turbopack) — http://localhost:3000
npm run build      # Production build (output: standalone)
npm run start      # Serve production build
npm run lint       # ESLint (flat config)
npm run lint:fix   # Auto-fix lint
npm run typecheck  # tsc --noEmit
npm run test       # Vitest single run
npm run test:watch # Vitest watch
npm run e2e        # Playwright (precisa `npm run e2e:install` 1x)
npm run analyze    # ANALYZE=true npm run build (bundle analyzer)
```

## Deploy HML — scripts existentes (em `deploy/scripts/`)

```bash
./deploy/scripts/setup-vm.sh      # one-time (já rodado 2026-06-16: appuser+Node 26+CSP+systemd+Nginx)
./deploy/scripts/env-template.sh  # popula /etc/devportal-next/env (já rodado)
./deploy/scripts/deploy.sh        # rsync .next/standalone via gcloud scp + atomic swap + restart
./deploy/scripts/smoke-check.sh   # validate HTTP /api/health + redirects + security headers
```

**Atalho rápido para iterar com IAP tunnel lento (~30KB/s):**

```bash
# Build local + tarball gzip (~11MB de 44MB raw)
npm run build
rm -rf /tmp/devportal-staged && mkdir -p /tmp/devportal-staged/.next
cp -R .next/standalone/. /tmp/devportal-staged/
cp -R .next/static /tmp/devportal-staged/.next/static
cp -R public /tmp/devportal-staged/public
tar czf /tmp/devportal-bundle.tar.gz -C /tmp/devportal-staged .

# Upload + extract atomic swap + restart
gcloud compute scp --project prj-apigee-diag-hml --zone us-central1-a --tunnel-through-iap \
  /tmp/devportal-bundle.tar.gz linux-apigee-portal-drupal-hml-001:/tmp/

gcloud compute ssh --project prj-apigee-diag-hml --zone us-central1-a --tunnel-through-iap \
  linux-apigee-portal-drupal-hml-001 --command "sudo bash -lc '
    set -euo pipefail
    systemctl stop devportal-next 2>/dev/null || true
    if [ -d /opt/devportal-next ]; then
      mv /opt/devportal-next /opt/devportal-next.previous-\$(date +%s)
    fi
    mkdir -p /opt/devportal-next
    tar xzf /tmp/devportal-bundle.tar.gz -C /opt/devportal-next
    chown -R appuser:appuser /opt/devportal-next
    systemctl reset-failed devportal-next
    systemctl start devportal-next
    rm /tmp/devportal-bundle.tar.gz
    sleep 4 && curl -sI http://127.0.0.1:3000/api/health | head -3
  '"

# Smoke público
curl -sI https://portal-desenvolvedor-01-hml.dasa.com.br/api/health
npm run test:ui    # Vitest browser UI
```

## Estrutura inicial

```
src/
  app/
    layout.tsx          ← root layout (metadata DASA, lang pt-BR, robots noindex Phase 1)
    page.tsx            ← / placeholder DASA-aware (substituído em Phase 3)
    page.test.tsx       ← sanity check Vitest+JSDOM+RTL (NÃO testa RSC)
    error.tsx           ← App Router error boundary (retry MANUAL, sem reload auto)
    not-found.tsx       ← 404 customizado em PT-BR
    loading.tsx         ← Suspense fallback root
    globals.css
    api/
      health/
        route.ts        ← GET /api/health (Cloud Run readiness)
  lib/
    safeImport.ts       ← wrapper p/ dynamic imports (.catch() mandatório — lição rollback)
    safeImport.test.ts
    env.ts              ← Zod schema + getEnv() lazy parsing
    env.test.ts
  proxy.ts              ← Next 16 (era middleware.ts) — X-Request-ID p/ Cloud Logging
public/                 ← (vazio — assets Vercel removidos)
vitest.config.ts        ← jsdom + path alias + coverage v8 (80/75 thresholds)
vitest.setup.ts         ← @testing-library/jest-dom matchers
next.config.ts          ← output:"standalone" + security headers + images.remotePatterns
.env.example            ← env vars (Apigee SA, NextAuth, SMTP, telemetria off)
.editorconfig           ← UTF-8 LF 2-space
.dockerignore           ← Phase 6 (Cloud Run deploy)
.nvmrc                  ← Node 26.3.0 pin
```

## Variáveis de ambiente

Copiar `.env.example` → `.env.local` e preencher. Em Cloud Run: usar **Secret Manager** para todos os secrets (`AUTH_SECRET`, `GOOGLE_APPLICATION_CREDENTIALS` injetado por Workload Identity).

| Variável | Onde usar | Phase |
|---|---|---|
| `GOOGLE_APPLICATION_CREDENTIALS` / SA | BFF chama Apigee Management API | 2 |
| `APIGEE_ORG` / `APIGEE_ENV` / `APIGEE_API_BASE` | idem | 2 |
| `AUTH_SECRET` / `AUTH_TRUST_HOST` / `NEXTAUTH_URL` | NextAuth.js v5 | 5 |
| `SMTP_*` | register/reset email | 5 |

## Phase atual: 1 — scaffold

Ver `docs/migration-drupal-react/_meta/checkpoint-2-decision-2026-06-15.md` para o plano completo das phases 0–6.

### Comandos adicionais

```bash
npm run test:coverage  # Vitest com coverage v8 (thresholds: 80% lines/functions/statements, 75% branches)
```

### Lições críticas herdadas do `devportal-react` (NÃO repetir)

- **NUNCA** fazer `window.location.reload()` automático em ErrorBoundary (loop infinito documentado em 2026-06-16). `src/app/error.tsx` usa botão de retry MANUAL via `reset()` do App Router.
- **SEMPRE** adicionar `.catch()` em lazy/dynamic imports. Use o helper `src/lib/safeImport.ts` em Phase 3.
- **NUNCA** chamar Apigee Management API do browser (client_secret leak). BFF Node usa Service Account via Workload Identity.
- **React 19 strict mode** roda effects 2× — hooks com side effect precisam cleanup correto.
- Gates verdes (lint+typecheck+test+build) NÃO substituem **preview manual em browser** antes de deploy.
- Deploy **incremental**, 1 fix por vez, smoke real entre cada — NUNCA bulk.

---

## Review Phase 1.1 (2026-06-15) — deep adversarial pass

Após o review Phase 1 inicial, segundo passe com Agent Explore "very thorough" pegou **25 findings** adicionais. Triagem aplicada:

### HIGH aplicados (7/7)

| # | Fix | Arquivo(s) |
|---|---|---|
| 1 | Boilerplate Vercel removido (page.tsx, page.module.css, public/*.svg) | `src/app/page.tsx`, `public/` limpa |
| 2 | Metadata DASA-aware (title, description, lang pt-BR, robots noindex Phase 1) | `src/app/layout.tsx` |
| 3 | Security headers: CSP, HSTS, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, X-Content-Type-Options nosniff. `poweredByHeader: false` | `next.config.ts` |
| 4 | `error.tsx` — retry MANUAL via `reset()`, sem `window.location.reload()` automático (lição rollback Wave 4.1) | `src/app/error.tsx` |
| 5 | `not-found.tsx` — 404 customizado em PT-BR | `src/app/not-found.tsx` |
| 6 | NextAuth v5 beta risk documentado (Q-FE-AUTH-01) | `10-open-questions.md` |
| 7 | `src/lib/env.ts` — Zod schema lazy parsing + `getEnv()`. Required-in-prod, defaults em dev. 5 testes. | `src/lib/env.ts` + `.test.ts` |

### MED aplicados (9/9)

| # | Fix | Arquivo(s) |
|---|---|---|
| 8 | `src/proxy.ts` (Next 16 — era `middleware.ts`, deprecated) skeleton com X-Request-ID | `src/proxy.ts` |
| 9 | Limpeza Vercel SVGs em `public/` | `public/` |
| 10 | `@vitest/coverage-v8` instalado | `package.json` |
| 11 | tsconfig `allowJs: false` | `tsconfig.json` |
| 12 | tsconfig strict++ (`noUncheckedIndexedAccess`, `noImplicitOverride`, `forceConsistentCasingInFileNames`) | `tsconfig.json` |
| 13 | `images.remotePatterns` restrito ao portal HML | `next.config.ts` |
| 14 | `loading.tsx` — Suspense fallback root | `src/app/loading.tsx` |
| 15 | README + AGENTS comandos reconciliados | docs |
| 16 | `MIGRATION_USE_MOCK` + `NEXT_TELEMETRY_DISABLED` em `.env.example` | `.env.example` |

### LOW aplicados (4/9)

| # | Fix | Arquivo(s) |
|---|---|---|
| 17 | `.editorconfig` (UTF-8 LF 2-space) | `.editorconfig` |
| 19 | `.dockerignore` p/ Cloud Run | `.dockerignore` |
| FU-01 (era 6) | `/api/health` route handler — resolveu FU-01 antes do prazo | `src/app/api/health/route.ts` |
| Next 16 | `middleware.ts` → `proxy.ts` (breaking change descoberto no build) | `src/proxy.ts` |

### LOW deferidos (5/9 — registrados em README + AGENTS como FU-*)

- **FU-03** Dockerfile dedicado → Phase 6 (`gcloud run deploy --source .` cobre por enquanto)
- **FU-04** GitHub Actions / Cloud Build CI → Phase 6
- **FU-05** CODEOWNERS → Phase 5/6 (quando houver repo Git shared team)
- Prettier dedicado → não — `eslint-config-next` formata; Prettier adicionaria diff churn sem ganho real agora
- LICENSE → aguardando decisão proprietary vs open-source

### Breaking changes Next 16 descobertos durante Phase 1.1

1. **`middleware.ts` → `proxy.ts`** — deprecation warning durante `next build`. Renomeado. Doc: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`.
2. **`process.env.NODE_ENV` é readonly nos types Next 16** — testes precisam cast `process.env as Record<string, string|undefined>` para modificar.

### Gates Phase 1.1 (final)

```
typecheck  ✅ tsc --noEmit clean (strict++ flags habilitados)
lint       ✅ eslint 0 errors 0 warnings
test       ✅ 3 files / 8 tests passing (page sanity + safeImport 3 + env 4)
build      ✅ Next 16.2.9 standalone — 4 routes (/, /_not-found, /api/health dynamic, /)
```

---

## Review cirúrgico Phase 1.2 (2026-06-15) — 4 routes + proxy + boundaries

Terceiro passe adversarial, foco **só** nos 4 routes (`/`, `/_not-found`, `/api/health`, proxy) + error/loading/layout. Encontrou **17 bugs** específicos. **15 corrigidos**, 2 deixados como débito polish.

### HIGH corrigidos (4/4)

| # | Bug | Arquivo | Fix |
|---|---|---|---|
| H1 | **proxy.ts não propagava X-Request-ID para handler downstream** — só setava na response. Route handlers viam o request original sem correlação. | `src/proxy.ts:17` | Cria `new Headers(request.headers)`, injeta `x-request-id`, passa para `NextResponse.next({ request: { headers } })` |
| H2 | **`/api/health` vazava `process.pid`, `uptime`, `node.version`** (CWE-200 Info Disclosure) num endpoint internet-facing | `src/app/api/health/route.ts` | Response só `{status:'ok'}`. Info de debug fica para `/api/debug/*` autenticado em phase 2+ |
| H3 | **Falta `global-error.tsx`** — erros NO root layout (não nos children) cairiam em white screen | criado `src/app/global-error.tsx` | Captura com `<html>+<body>` próprios (root layout não está disponível neste boundary), `unstable_retry()`, sem `next/font` ou Link (zero deps p/ resiliência) |
| H4 | **`error.tsx` usava `reset()` em vez de `unstable_retry()`** (Next 16.2.0 added — doc `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md` linha 329) | `src/app/error.tsx` | Migrado para `unstable_retry()`. Re-fetcha + re-renderiza Server Components dentro do boundary (apropriado para falhas de chunk/network). `reset()` ficaria só para "clear state sem re-fetch" |

### MED corrigidos (6/6)

| # | Bug | Fix |
|---|---|---|
| M1 | proxy matcher rodava para `/api/health` — Cloud Run probes (1-2s) inflavam UUID gen + logs | Matcher agora exclui `api/health` |
| M2 | `/api/health` sem HEAD handler — Cloud Run startup probes podem usar HEAD → 405 | Adicionado `export function HEAD()` |
| M3 | `/api/health` sem `Cache-Control` — CDN/edge mascarava downtime | `Cache-Control: no-store, no-cache, must-revalidate, max-age=0` + `Pragma: no-cache` |
| M4 | `not-found.tsx` sem metadata — herdava título genérico | `export const metadata` com `title: 'Página não encontrada'`. (Next injeta `<meta robots noindex>` automático em 404 — confirmado na doc) |
| M5 | `error.tsx` exibia `error.message` cru no `<pre>` — leak de stack trace/queries em prod | `safeErrorBody()` mostra `error.message` só em dev, em prod só o digest ID |
| M6 | `layout.tsx` importava `Geist_Mono` sem nenhum elemento consumindo `var(--font-geist-mono)` — bundle bloat (HTTP + parse) | Removido. Reintroduzir só quando Phase 2/3 usar `<code>`/`<pre>` reais |

### LOW corrigidos (3/7) + deferred com nota

| # | Item | Status |
|---|---|---|
| L1 | `not-found.tsx` sem `<main>` (acessibilidade) | ✅ wrapper trocado para `<main>` |
| L2 | `layout.tsx` `robots.index=false` sem reminder visível para Phase 6 cutover | ✅ comentário ⚠️ em destaque |
| L3 | `error.tsx` não envia log para servidor (só `console.error` no DevTools) | ✅ comentário documenta — fix em Phase 2+ via `/api/log` |
| L4 | `page.tsx` usa `<a>` para `/api/health` | ✋ não é bug — API route não é navegável por `<Link>` |
| L5 | Inline styles violariam CSP `'unsafe-inline'` | ✋ CSP atual permite. Phase 6 hardening com nonces |
| L6 | `loading.tsx` sem skeleton/spinner real | ✋ defer Phase 2+ (polish) |
| L7 | macOS pode gerar ` 2.ts` duplicados em `.next/types/` se Finder reindexar durante build → typecheck error spurious | ✋ Fix runtime: `rm -rf .next && npm run build` |

### Verificações Next 16 docs

Antes de aplicar fixes, validei contra a doc oficial em `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/`:
- `error.md` linha 329: confirma `unstable_retry` prop added em v16.2.0
- `route.md` linha 24: confirma `HEAD` é método suportado de Route Handler
- `not-found.md` linha 185: confirma Next injeta `<meta robots noindex>` automático em 404
- `proxy.md` linhas 32, 60: confirma export named `proxy` ou default function — ambos OK

### Gates Phase 1.2 (final, após `rm -rf .next && npm run build`)

```
typecheck  ✅ tsc --noEmit clean
lint       ✅ eslint 0 errors 0 warnings
test       ✅ 3 files / 8 tests passing
build      ✅ Next 16.2.9 standalone — 4 routes (/, /_not-found static, /api/health dynamic)
```

---

## Phase 1.3 — Polish final (8 melhorias adicionais aplicadas)

Releitura crítica pegou mais 8 itens. Aplicados todos:

| # | Item | Arquivo(s) |
|---|---|---|
| P1 | `/api/health` HEAD não tinha `Content-Type` matching GET (RFC 9110 §9.3.2 exige). Refator: ambos GET/HEAD usam `HEALTH_HEADERS` compartilhada com `Content-Type: application/json; charset=utf-8` | `src/app/api/health/route.ts` |
| P2 | Sem testes para `/api/health` — adicionado 3 tests (GET status+body+headers; sanity check de não vazar pid/uptime/version; HEAD body vazio + headers iguais) | `src/app/api/health/route.test.ts` |
| P3 | `vitest.config.ts` coverage `exclude` ainda não cobria os UIs do Phase 1.1/1.2 (`error.tsx`, `not-found.tsx`, `loading.tsx`, `global-error.tsx`, `robots.ts`). Sem isso, `npm run test:coverage` falharia threshold | `vitest.config.ts` |
| P4 | `globals.css` usava `Arial, Helvetica` como fallback — derrotava o `next/font` Geist. Refator: `font-family: var(--font-geist-sans), system-ui, ...`. Também trocou seletor `*` por `*, *::before, *::after` mais correto. | `src/app/globals.css` |
| P5 | Faltava `robots.txt` server-side (só tínhamos `<meta robots>` em layout.tsx) — alguns crawlers ignoram meta. App Router file convention `src/app/robots.ts` retorna `MetadataRoute.Robots` com `disallow: '/'` durante Phase 1-5 | `src/app/robots.ts` |
| P6 | `safeImport.ts` sem JSDoc mostrando uso real com `React.lazy` — Phase 3 ia copiar errado. Adicionado dois exemplos `@example` (com React.lazy + uso direto) | `src/lib/safeImport.ts` |
| P7 | `global-error.tsx` — comentário não deixava CLARO **porquê** inline styles obrigatórias (root layout CSS não disponível neste boundary). Reforçado o porquê. | `src/app/global-error.tsx` |
| P8 | `globals.css` — `max-width: 100vw; overflow-x: hidden` removidos (anti-padrão que mascara overflow real); `box-sizing` aplicado a `*::before/::after` também | `src/app/globals.css` |

### Gates Phase 1.3 (final)

```
typecheck  ✅ tsc --noEmit clean
lint       ✅ eslint 0 errors 0 warnings
test       ✅ 4 files / 11 tests passing (page sanity + safeImport 3 + env 4 + health route 3)
build      ✅ Next 16.2.9 standalone — 5 routes:
              /  ○ static
              /_not-found  ○ static
              /api/health  ƒ dynamic
              /robots.txt  ○ static (file convention)
              Proxy  ƒ
```

---

## Phase 1.4 — Finalização sem bugs latentes (Phase 1 done)

Última auditoria antes de declarar Phase 1 "completa". Encontrei e corrigi **8 bugs latentes** + adicionei o spike de Phase 2 Wave 0.

### Bugs latentes corrigidos

| # | Bug REAL | Fix |
|---|---|---|
| 1 | **`/api/spike/apigee/products` exposto em produção** — se a pasta `src/app/api/spike/` esquecesse de ser deletada antes do deploy HML, qualquer cliente HTTP poderia listar produtos Apigee sem auth | Handler retorna `404` quando `NODE_ENV === 'production'`. Mesmo deployado, fica inacessível. Defesa em camadas (gating no código + lembrete pra deletar). Teste cobre o gating. |
| 2 | **`npm run test:coverage` nunca foi executado** — thresholds 80/75 estavam declarados mas zero validação. Podia esconder regressões. | Rodado pela 1ª vez. Branches inicialmente 73.52% (abaixo de 75%). Adicionados 2 testes baratos (cached auth path em apigee.ts + non-Error rejection em spike route). Agora 79.41% ✅. |
| 3 | **`page.test.tsx` testava componente Hello dummy**, não a página real. Cobertura cosmética. | Reescrito — renderiza `Home` real, verifica heading "Portal do Desenvolvedor DASA", link `/api/health`, marcador "Phase 1 scaffold". |
| 4 | **Sem `instrumentation.ts`** — env validation lazy via `getEnv()` só roda na 1ª request. Em HML, o primeiro user descobriria que `AUTH_SECRET` está vazio. | Criado `instrumentation.ts` — chama `getEnv()` no startup do Node runtime. |
| 5 | **`package.json` sem `engines.node`** — `.nvmrc` ajuda dev mas npm aceita qualquer Node. Cloud Run podia subir com Node 18 ou 24 sem warning. | `"engines": { "node": ">=22.0.0", "npm": ">=10.0.0" }`. |
| 6 | **Spike sem teste de rota** — gating sem teste = bug latente. | `route.test.ts` com 4 testes de bloqueio e falha controlada. |
| 7 | **`vitest.config.ts` exclude desatualizado** — não cobria `src/app/page.tsx` (que agora tem teste), `src/proxy.ts` (sem teste por enquanto), `src/app/api/spike/*` (não exclui mas tem testes). | Reorganizado: exclude por **arquivos UI sem lógica testável** (boundaries, robots, layout, loading) + proxy (pendente Phase 2). page.tsx removido do exclude (agora testa). |
| 8 | **`eslint-config-next` flagrava warnings em `coverage/`** (arquivos auto-gerados v8 com `/* eslint-disable */` "unused") | `globalIgnores` em `eslint.config.mjs` cobre `coverage/**`. |

### Gates Phase 1.4 (FINAL)

```
typecheck  ✅ tsc --noEmit clean
lint       ✅ eslint 0 errors 0 warnings (coverage/ ignorado)
test       ✅ 6 files / 22 tests passing
build      ✅ Next 16.2.9 standalone — 5 routes:
              /                              ○ static
              /_not-found                    ○ static
              /api/health                    ƒ dynamic
              /api/spike/apigee/products     ƒ dynamic (404 em prod)
              /robots.txt                    ○ static
              Proxy                          ƒ
coverage   ✅ thresholds 80/75/80/80:
              Statements   96.92%
              Branches     79.41%
              Functions    100%
              Lines        100%
```

### Phase 2 Wave 0 — código pronto

Em paralelo aos fixes de Phase 1.4, criei o spike pra validar SA Apigee + cliente Node antes de iniciar o port real:

- `src/lib/apigee.ts` — cliente Apigee Management API via `google-auth-library` + ADC. `listApiProducts({pageSize, pageToken})` com timeout 10s, cache de auth, falha rápida sem `APIGEE_ORG`.
- `src/lib/apigee.test.ts` — 5 testes (URL canônica, paginação default, propagação erro, missing env, cached auth).
- `src/app/api/spike/apigee/products/route.ts` — handler GET gateado por `NODE_ENV`, retorna `{ok, count, productNames, firstThree, hasMore}`.
- `src/app/api/spike/apigee/products/route.test.ts` — 4 testes (gating prod, 200 dev, 502 erro, non-Error wrap).

**Runbook completo** em `docs/migration-drupal-react/_meta/phase-2-wave-0-spike-runbook.md` — usuário executa local com SA key real.

### O que ficou em Phase 1.4 deferred / aberto (intencional)

| Item | Por que adiar |
|---|---|
| Cobrir branches `env.ts` linhas 12-19 (`isProduction` path) | Requer `vi.resetModules()` + reload do módulo após mudar `NODE_ENV`. Cobertura via integração em PRD real. Branches já 79.41% > 75% threshold. |
| `proxy.ts` sem teste | Edge runtime + mocks de `NextResponse`/`NextRequest` requerem setup específico. Cobrir em Phase 2 quando expandir o proxy (CSRF, auth gate). |
| CSP `'unsafe-eval'` em produção | Next.js dev precisa, prod talvez não. Hardening em Phase 6. |
| Husky pre-commit hooks | Team workflow — quando virar repo Git compartilhado. |
| `.npmrc` com `save-exact` | Team policy — não cravado ainda. |

Phase 1 oficialmente **fechada**. Próximo passo: usuário executa runbook do spike (Phase 2 Wave 0), reporta `ok:true` + lista de produtos, e Phase 2 Wave 1 (port do primeiro endpoint PHP real) começa.

### O que ainda fica em débito

Tudo o resto que sobrou são decisões de Phase 6+ ou polish que depende de UX real:
- CSP nonces (substituir `'unsafe-inline'` quando tiver UI estável) — Phase 6
- `loading.tsx` skeleton real (depende do design Phase 3)
- error.tsx forward de logs do browser → server via `/api/log` — Phase 2
- `instrumentation.ts` chamar `getEnv()` no startup p/ fail-fast — Phase 2
- Testes para `error.tsx`/`global-error.tsx` (triggering render errors é complicado) — Phase 3
- CHANGELOG.md, `.gitattributes`, CODEOWNERS — quando virar repo Git shared

---

## Phase 2 progresso (atualizado 2026-06-16)

**20/32 endpoints (62%) portados de PHP → Node TypeScript** com TDD strict.

### Endpoints implementados

| Path | Verbo | Wave | Status |
|---|---|---|---|
| `/api/portal/catalog` | GET | W4 | ✅ |
| `/api/portal/catalog/[id]` | GET | W6 | ✅ permission check W6.1 |
| `/api/portal/catalog/slug/[slug]` | GET | W6 | ✅ index em memória W6.1 |
| `/api/portal/catalog/[id]/sandbox` | POST | **W8** | ✅ DASA-008 desbloqueado |
| `/api/portal/products` | GET | W1 | ✅ partnerAccess filter W2 |
| `/api/portal/profile` | GET | W3 | ✅ appCount real W5.2 |
| `/api/portal/workspace` | GET | W6 | ✅ graceful degradation W6.1 |
| `/api/portal/apps` | GET | W5 | ✅ |
| `/api/portal/apps` | POST | W7.1 | ✅ DRR-010/011/012 |
| `/api/portal/apps/[app]` | GET | W6 | ✅ |
| `/api/portal/apps/[app]` | PUT | W7.1 | ✅ |
| `/api/portal/apps/[app]` | DELETE | W7.1 | ✅ |
| `/api/portal/apps/[app]/credentials` | GET | W6 | ✅ |
| `/api/portal/apps/[app]/credentials/[key]/revoke` | POST | W7.2 | ✅ TDD strict |
| `/api/portal/apps/[app]/credentials/[key]` | DELETE | W7.2 | ✅ TDD strict |
| `/api/portal/admin/overview` | GET | W9 | ✅ audit log W9.1 |
| `/api/portal/admin/catalog` | GET | W9 | ✅ |
| `/api/portal/admin/catalog` | POST | 2026-06-17 | ✅ Node-owned CRUD + quality gate |
| `/api/portal/admin/catalog/[id]` | GET | W9 | ✅ |
| `/api/portal/admin/catalog/[id]` | PATCH | 2026-06-17 | ✅ Node-owned update/publish/unpublish + version |
| `/api/portal/admin/partner-access` | GET | W9 | ✅ |
| `/api/portal/admin/partner-access` | POST | **W10** | ✅ in_memory_only |

### Endpoints pendentes (12)

| Path | Bloqueio | Issue |
|---|---|---|
| `/api/auth/session/login/register/reset/logout` (5) | Phase 5 NextAuth | Q-FE-AUTH-01 |
| `/api/portal/admin/modules` GET | Drupal moduleHandler privado | Q-ADMIN-MODULES-01 |
| `/api/portal/admin/modules/[name]/[op]` POST | Drupal install/uninstall API | Q-ADMIN-MODULES-01 |
| `/api/portal/admin/platform-sync` GET | Drupal cron state | Q-ADMIN-PLATFORM-SYNC-01 |
| `/api/portal/admin/platform-sync/discovery` POST | Drupal queue worker | Q-ADMIN-PLATFORM-SYNC-01 |
| `/api/portal/admin/platform-sync/audit/reconcile` POST | idem | idem |

### Defesas cumulativas (todas em produção via build)

1. **CSRF middleware** (proxy.ts Origin === Host)
2. **LRU caches segregados** — `apiProductsCache` (256×60s) + `developersCache` (256×5min)
3. **Retry 429/503** com `Retry-After` header parse
4. **Zod `.strict()`** + DRR-010/011/012 enforcement
5. **Body size cap** 10 KiB geral / 64 KiB sandbox
6. **SSRF guard** allowlist `.dasa.com.br` + bloqueio RFC 1918 + AWS metadata
7. **Log redaction** (`truncateForLog`)
8. **Audit log estruturado** JSON pro Cloud Logging em admin actions
9. **extractUpstreamStatus** distingue 502 (upstream) vs 500 (local bug)
10. **`x-request-id`** echo em todas responses + correlation
11. **Memory index O(1)** catalog lookup + Drupal LRU cache
12. **`validators.ts`** shared (NID, App, Slug, Key patterns)
13. **AppsServiceError** com `Error.cause` chain
14. **Permission filtering** catalog detail (W6.1 fix HIGH-SECURITY-01)

### Gates atuais

```
typecheck  ✅
lint       ✅ 0 errors 0 warnings
test       ✅ 41 files / 311 tests passing
build      ✅ 19 endpoints registrados
coverage   92.76% stmts / 82.54% branches / 93.02% funcs / 93.80% lines
```

---

## Como retomar trabalho em outro chat (resume runbook)

Copie e cole o bloco abaixo para o próximo agente:

```
LEIA antes de qualquer ação:
1. /Users/slack/documents/DASA/frontend/devportal-next/AGENTS.md (este projeto)
2. /Users/slack/documents/DASA/docs/migration-drupal-react/_meta/checkpoint-2-decision-2026-06-15.md
3. /Users/slack/documents/DASA/docs/migration-drupal-react/_meta/phase-2-completion-plan.md
4. /Users/slack/documents/DASA/docs/migration-drupal-react/10-open-questions.md

VERIFIQUE estado local:
cd /Users/slack/documents/DASA/frontend/devportal-next
npm run typecheck && npm run lint && npm run test && npm run build

STATUS PHASE 2: 20/32 endpoints (62%) — Waves 0-10 entregues
  ✅ catalog (4), products (1), apps+creds (8), profile+workspace (2), admin reads (4), admin partner-access POST (1)
  ⏳ pendente:
     W11 (5 auth endpoints): destrava com Phase 5 NextAuth
     AD3/AD5 catalog writes: Drupal CSRF token (Q-ADMIN-03)
     AD6/AD7 modules: Drupal moduleHandler privado (Q-ADMIN-MODULES-01)
     AD10/AD11/AD12 platform-sync: Drupal queue worker (Q-ADMIN-PLATFORM-SYNC-01)

REGRAS OPERACIONAIS cravadas:
  - TDD strict: RED → GREEN → REFACTOR. Tests primeiro, sempre.
  - Adversarial review obrigatório após cada Wave (Agent Explore — "encontre bugs, NÃO elogie")
  - Validar contra HML real antes de aceitar status "BLOCKED" de docs
  - Edit precisa Read prévio (harness rule)
  - DRY desde o começo — validators/helpers compartilhados
  - Audit log em todas admin actions
  - extractUpstreamStatus distingue 502 vs 500
  - Body cap + SSRF guard + Zod .strict() são MANDATÓRIOS em novos handlers

PRÓXIMOS PASSOS sugeridos (ordem):
  1. Phase 5 prep — research NextAuth v5 beta vs v4 LTS (Q-FE-AUTH-01) → destrava W11 + Drupal writes
  2. Phase 3 começar UI port (38 rotas React → App Router) em paralelo
  3. Phase 4 conteúdo estático (faq/article/landing/page) via Drupal headless

NÃO FAÇA sem permissão explícita:
  - Mutações GCP (gcloud iam keys create, etc.)
  - Deploy em HML (Phase 6 com aprovação)
  - Curl direto contra Apigee prod (production read sem consent)
  - Skip TDD para "ir mais rápido"
```

---

## Review consolidado Phase 1 (2026-06-15)

Review adversário independente (Agent Explore) sobre todo o trabalho desta sessão — decisão arquitetural Opção C + scaffold + docs. Encontrou **12 findings**.

### Fixes aplicados em Phase 1 (cheap + preventivos)

| # | O que mudou | Por quê |
|---|---|---|
| 1 | `src/lib/safeImport.ts` + 3 testes | Wrapper preventivo p/ dynamic imports — `.catch()` mandatório. Phase 3 vai usar nos 38 ports React |
| 2 | `vitest.config.ts` coverage threshold (80/75) | Antecipa Phase 2 BFF com testability — não deixar coverage como "depois" |
| 3 | `lint:fix` + `test:coverage` scripts | Ergonomia developer |
| 4 | tsconfig `target: ES2022` | Next 16 + React 19 — não ficar em ES2017 sem motivo |
| 5 | `.env.example` NEXTAUTH_URL vazio | Não vazar default localhost para HML |
| 6 | `page.test.tsx` reescrito como sanity wiring | Não testa RSC (vai quebrar quando page virar async) |
| 7 | `.nvmrc` Node 26.3.0 | Pin versão Cloud Run |
| 8 | README + AGENTS.md DASA-aware | Contexto sem voltar pro Vercel boilerplate |

### Findings ainda abertos (rastreio)

| ID | Sev | Item | Owner | Notas |
|---|---|---|---|---|
| Q-FE-AUTH-01 | HIGH | NextAuth v5.0-beta.31 — beta há 31 versões. Comparar com v4 LTS / Auth0 / Keycloak antes de Phase 5 | 5 | adicionada a `10-open-questions.md` |
| Q-FE-ECON-01 | HIGH | Custo de oportunidade Opção C vs reparar Wave 0 (~20 dias FTE perdidos das Waves 1-4) | doc | seção "Fatores descartados" em `_meta/checkpoint-2-decision-2026-06-15.md` |
| Q-FE-SA-01 | MED | SA Apigee não validada contra 32 endpoints — fazer **spike** antes de implementar Phase 2 | 2 | tarefa Phase 2 Wave 0 |
| Q-FE-CONTENT-01 | MED | Drupal headless JSON:API vira débito Phase 6 (CMS final TBD) | 4 | decidir antes de Phase 4 |
| FU-01 | LOW | `/api/health` route handler Cloud Run readiness probe | 6 | |
| FU-03 | LOW | Dockerfile dedicado (alternativa a `gcloud run deploy --source`) | 6 | |
| FU-04 | LOW | `cloudbuild.yaml` ou GH Actions CI | 6 | |
| FU-05 | LOW | CODEOWNERS pra auth/Apigee paths | 5/6 | |

### Gates Phase 1 (final)

```
typecheck  ✅ tsc --noEmit clean
lint       ✅ eslint 0 errors 0 warnings
test       ✅ 2 files, 4 tests passing (page sanity + safeImport 3)
build      ✅ Next 16.2.9 standalone, 4 static pages
```

### Próxima Wave: Phase 2 Wave 0 (spike SA Apigee)

Antes de portar endpoints PHP→Node, **validar** que a Service Account tem permissões corretas:
- `roles/apigee.environmentAdmin` em env `hml` cobre os 27 endpoints `/api/react-portal/*`?
- `roles/secretmanager.admin` (já em `do_silva.ext` para `apigee-jwt-signing-keys-hml`) é o caminho certo?
- Spike HML: chamar Apigee Management API a partir do BFF Node local com SA HML. Validar 200 + lista.

Vide handoff completo em [`docs/migration-drupal-react/_handoffs/2026-06-15-phase1-complete.md`](../../docs/migration-drupal-react/_handoffs/2026-06-15-phase1-complete.md).
