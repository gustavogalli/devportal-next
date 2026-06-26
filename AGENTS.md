<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

---

# AGENTS.md — devportal-next

## Contexto do projeto (LEITURA OBRIGATÓRIA)

**O que é:** greenfield Next.js 16 + Node BFF (VM HML systemd + Nginx) substituindo Drupal+React do Portal do Desenvolvedor DASA / Apigee. **NAO Cloud Run, NAO Docker** (decisao 2026-06-16). Referencias antigas a "Cloud Run" em waves anteriores sao historicas.

**Decisão arquitetural (checkpoint 2 fechado 2026-06-15):**
- `../../docs/migration-drupal-react/_meta/checkpoint-2-decision-2026-06-15.md` — Opção C escolhida
- Apigee **NÃO É TOCADO** (proxies, sharedflows, target servers, KVMs ficam)
- Drupal+React legado (`dasa_portal_fixes` + `devportal-react`) continua em HML em **modo manutenção** até cutover

**Estado HML atual:** Wave 0 bundle (rollback total 2026-06-16). Wave 1-4 fixes do React perdidos por loop infinito de ErrorBoundary. Drupal mantido (DRR-003/009/010/011/012, partner_access, Apigee deploys).

---

### Atualizacao incremental - 2026-06-26 (review de auth/segurança + fix do bug de login + DEPLOY HML) — 🔐 5 reviews adversariais, fixes TDD, no ar

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 196 files / 1747 pass / 17 skip   (+2 files vs 4-blocos: clientIp.test, sameOrigin.test + casos)
build       ✅ Compiled successfully (standalone) — BUILD_ID 3sEso6P9uBS_EWe5rRBzI
deploy HML  ✅ no ar (swap atômico c/ injeção de bindings Linux); smoke loopback + borda pública 200
```

**Origem:** o owner reportou um bug de login ("loga e diz senha errada porém logado / precisa logar 2×; às vezes não loga") e pediu **review total de auth+segurança com TDD + reajuste de segurança + deploy do fix em HML**. Diagnóstico + 5 reviews adversariais paralelos (subagentes) → fixes TDD → gates verdes → deploy real (autorizado). Código só Node/Next.js.

**Bug de login (2 causas, corrigidas):**
- **Bug 1 — "logar 2×":** `signin/page.tsx` fazia `signIn(redirect:false)` + `router.push('/dashboard')` SEM `router.refresh()`. O Router Cache do App Router servia o shell deslogado (prefetch anterior) → o servidor renderizava sem a sessão nova → parecia falha; logar de novo "resolvia". Fix: `router.push` **+ `router.refresh()`**. +teste.
- **Bug 2 — "às vezes não loga":** `loginFlood.ts` travava a conta por **6h** após 5 erros, e o gate de flood roda ANTES de validar → senha CERTA aparecia como "inválida" por 6h, sem aviso e sem o clear-on-success rodar. Fix: janela conta **6h→15min**, IP **1h→10min** (limite 50→100 p/ tolerar NAT). +teste de janela deslizante.

**5 reviews adversariais (subagentes):** login/sessão · cadastro/reset/tokens · CSRF/XSRF/headers · RBAC/admin · SSRF/sandbox/segredos. **0 HIGH remotamente explorável**; postura sólida (28/28 rotas admin com `adminGate` na 1ª linha, sem privilege-escalation por mass-assignment, DTOs allowlist sem `passwordHash`/`consumerSecret`, partner-access fail-closed, SSRF guard/sanitizer/SQL-param robustos). Aplicados:
- **🔴 Papéis stale (2 agentes):** `getCurrentUser` (`lib/auth.ts`) devolvia `roles` do JWT (30d) → admin revogado seguia admin. Agora usa `liveUser.roles` (frescos, I/O zero). +testes.
- **🟠 CSRF "fazer funcionar":** `sameOrigin.ts` derivava o scheme de `request.url` (=http atrás do Nginx) → porta 80 vs Origin 443 → **403 em TODA mutação `/api/portal/*`** (latente; smokes eram GET). Agora usa `x-forwarded-proto`. +`sameOrigin.test.ts`.
- **🟠 IP spoofável:** `getClientIp` usava o 1º hop do `X-Forwarded-For` (controlado pelo cliente). Agora prefere `X-Real-IP` (Nginx, não-spoofável). +`clientIp.test.ts`.
- **🟠 SSRF no `bffClient`:** `buildBffUrl` derivava o destino do `Host` do cliente e anexava o Cookie. Agora SEMPRE loopback `http://127.0.0.1:PORT`. +teste.
- **🟠 Timing oracle:** `validateCredentials` negava blocked/pending SEM argon2. Agora roda verify dummy (mesmo custo) antes de negar. Testes atualizados.
- **🟢 Hardening:** `checkBodySize` em `verify-email`/`reset-password`; min de senha do reset **8→12** (alinha ao cadastro).

**Deploy HML (autorizado):** build `3sEso6P9uBS_EWe5rRBzI` via `swap.sh` (injeta `@node-rs/argon2-linux-x64-gnu`+`@img/sharp-linux-x64` do bundle vivo → swap atômico → rollback automático → smoke). **Sem migração.** Rollback: `/opt/devportal-next.previous-1782498103`. Smoke: loopback `/api/health`,`/signin`,`/apis`,`/api/auth/csrf`,`/dashboard` + borda pública `/api/health`,`/signin`,`/apis` → 200.

**Deferidos com motivo (próximos):** **Nginx `realip`** (`set_real_ip_from` faixas GCP LB 130.211.0.0/22 + 35.191.0.0/16; já no `deploy/nginx/devportal-next.conf` do repo, NÃO aplicado no Nginx vivo p/ não arriscar config de produção — o fix do `clientIp` já é spoof-proof sem ele) · **CSP `script-src 'unsafe-inline'`→nonce** · **invalidação de tokens na reemissão + de sessões JWT no reset** (precisa `tokenVersion`/schema) · **register sem rate-limit + 409 enumerável + argon2 antes do dup-check** · **shell usa `auth()` cru** (exposição só de UI; dados já negam) · **dev-header auth só por `NODE_ENV`** (mitigado: unit já seta `NODE_ENV=production`) · **sandbox `response.text()` sem cap** + **YAML bomb em cascata na serialização** (admin-only) · **CSRF guard em register/password-reset** + **Host allowlist no Nginx** (LOW).

---

### Atualizacao incremental - 2026-06-26 (4 blocos admin + git PortalDev + DEPLOY HML) — 🚀 Workflow/Taxonomia/Papéis‑Extensões/Busca ENTREGUES e DEPLOYADOS em HML

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 194 files / 1733 pass / 17 skip   (+5 files/+38 testes do Bloco 4 vs Bloco 3: 194/1733… ; acumulado +25 files vs F5.4 lote 2: 169/1518)
build       ✅ Compiled successfully (standalone) — BUILD_ID rZnmx17X96xYDAEoTQP33
```

**Escopo:** os **4 blocos administrativos estilo Drupal** (construídos pelo MAIN LOOP, TDD, review adversarial por bloco) + commit no repo novo + **deploy real em HML** (autorizado pelo owner). Código só Node/Next.js.

**Entregue (4 blocos):**
- **Bloco 1 — Workflow/moderação + revisões:** estados `draft→review→scheduled→published`; `content_revisions` (histórico + reverter); agendamento via visibilidade lazy (`asPublicView`) + endpoint `/api/internal/content-cron` (token `CONTENT_CRON_TOKEN`) + systemd timer. `ContentEditor`/`ContentActions`/`RevisionHistory`. Review: 6 achados, 3 corrigidos (race do recordRevision + UNIQUE/retry; parseScheduledFor; asPublicView).
- **Bloco 2 — Taxonomia/categorias:** `taxonomy_vocabularies` + `taxonomy_terms` (parent hierárquico, anti-ciclo na escrita E na renderização `buildTermTree`); `TaxonomyManager`, `/admin/taxonomy`, `/categories` + `/categories/[slug]`. Review: 4 achados, todos tratados.
- **Bloco 3 — Papéis & permissões + Extensões/Módulos:** `portal_roles` (administrator travado em todas as permissões; papéis de sistema não-deletáveis; `sanitizePermissions` anti‑escalonamento) + visão "Extend" (`portal_module_state`, gate `core` sempre-on). `permissions.ts`/`catalog.ts` client-safe. `RolesManager`/`ExtensionsManager`, `/admin/roles` + `/admin/extend`. Review: 0 bug real (reusa padrões já endurecidos; `enabled` validado boolean estrito; regex de id forte; retry ER_DUP).
- **Bloco 4 — Busca avançada + facetas:** `src/lib/search/` (`ranking.ts` puro: normalize/tokenize/scoreFields AND + pesos por campo; `searchService.ts` server-only) — busca full-text de **conteúdo publicado (sempre)** + **APIs do catálogo (só autenticado — respeita partner-access)**, facetas por tipo/categoria; rota pública `/api/portal/search`, página `/search` (form/links GET SSR) + `SearchBox`. Review: 2 HIGH corrigidos (break no `countOccurrences` anti-DoS; guard `isInternalPath` anti href hostil) + 1 hardening (categoria whitespace); falso positivo (boundary collision) descartado.

**Git:** repo em `frontend/devportal-next`; remote `origin` trocado `portal.git → git@github.com:dwilllian/PortalDev.git` (PRIVADO, confirmado). Commit `feat: blocos administrativos…` (405 paths; `.env.local`/`node_modules`/`.next` fora). SSH‑over‑443 configurado (rede DASA bloqueia :22). **Push final via Fork** (não há chave SSH/token neste shell — `Permission denied (publickey)`); ver memória `dasa-git-push`.

**🚀 DEPLOY HML (autorizado, executado, verificado ponta-a-ponta):** build `rZnmx17X96xYDAEoTQP33` no ar em `https://portal-desenvolvedor-01-hml.dasa.com.br` (era `Y13SPey82KHRoCs7FLMmQ`).
- **App (VM)**: swap atômico **com injeção dos bindings Linux** (`@node-rs/argon2-linux-x64-gnu` + `@img/sharp-linux-x64`) copiados do bundle vivo — o `deploy.sh` padrão NÃO trata o Mac→Linux e derrubaria o serviço. Serviço `active`, rollback em `/opt/devportal-next.previous-1782494594`.
- **Cloud SQL**: migrações **0007–0011 aplicadas** (content_items, content_revisions, taxonomy_*, portal_roles, portal_module_state + colunas `categories_json`/`image_url` na api_docs — `0011` guardada por information_schema, MySQL 8 sem ADD IF NOT EXISTS). Aditivas, sem DROP, sem perda de dados. `deploy.sh` NÃO aplica migrações; foram via `mysql` (creds da `DATABASE_URL`, proxy 127.0.0.1).
- **Agendamento**: `CONTENT_CRON_TOKEN` gerado na VM + timer `devportal-content-cron` ativo (5min); teste `{"promoted":0}` (200).
- **Smoke**: `/search`, `/categories`, `/apis`, `/admin/roles`, `/admin/extend`, `/admin/taxonomy` → 200 (loopback E borda pública); `/api/portal/search` JSON válido.
- **Pendências/notas:** papéis de sistema semeados pelo `ensureSystemRoles` no 1º acesso a `/admin/roles` (`portal_roles` vazia até lá). Timer `devportal-discovery` **não** instalado (muta catálogo, opt‑in/gated). Procedimento completo na memória `dasa-deploy-hml`.

---

### Atualizacao incremental - 2026-06-26 (F5.4 lote 2 — tema) — ✅ Tema segue `prefers-color-scheme` + script anti-flash (no-flash)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 169 files / 1518 pass / 17 skip   (+1 file/+14 testes vs lote 1: 168/1504)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** **F5.4 lote 2** — "polish do tema claro/escuro". Antes: default `data-theme="light"` **hardcoded** no `<html>` → quem tem o SO em dark via light por padrão; e o `ThemeToggle` só aplicava o tema salvo **pós-hidratação** (no `useEffect`) → **flash** de tema errado no 1º paint para quem tinha `dark` salvo. TDD strict; código só Node/Next.js; **0 mutação externa**.

**Entregue:**
- **`src/lib/theme.ts`** (NOVO, módulo puro compartilhado server+client — sem React/`server-only`): `Theme`, `THEME_STORAGE_KEY`, **`resolveInitialTheme(saved, prefersDark)`** (escolha salva tem precedência; senão segue o SO; valor inválido → SO) e **`themeInitScript`** (string do script anti-flash, IIFE tolerante a falhas).
- **`src/app/layout.tsx`** — `<html … suppressHydrationWarning>` (o script ajusta `data-theme` no client antes da hidratação — mismatch deliberado, padrão next-themes) + **`<script dangerouslySetInnerHTML={{__html: themeInitScript}}>`** como 1º filho do `<body>`: roda síncrono **antes do 1º paint**, lê `localStorage`/`prefers-color-scheme` e seta `data-theme` → **elimina o flash**. (CSP permite: `script-src 'self' 'unsafe-inline'` no `next.config.ts`.)
- **`src/components/ThemeToggle.tsx`** — passa a usar `resolveInitialTheme` (lê `localStorage` **e** `matchMedia`) p/ alinhar o ícone ao tema real (sem reverter o script) + **listener `matchMedia('change')`** que segue o SO em tempo real **enquanto não houver escolha manual salva** (após o 1º toggle, a escolha do usuário manda). `window.matchMedia?.` defensivo (não quebra sem matchMedia).
- **Testes:** `src/lib/theme.test.ts` (NOVO, 10 — `resolveInitialTheme` + conteúdo do script + **execução real do `themeInitScript` em jsdom**: aplica dark p/ SO-dark, escolha salva vence o SO, tolera `localStorage` que lança) · `ThemeToggle.test.tsx` (+4: init por prefers-dark, precedência do salvo, segue o SO via `dispatch`, ignora o SO após escolha manual; mock `matchMedia` com `addEventListener`/`dispatch`).

**Review adversarial — 0 bug.** `suppressHydrationWarning` cobre o `data-theme` do `<html>` (o script no body é determinístico → sem mismatch). O effect do ThemeToggle **espelha** o script (`resolveInitialTheme`) → idempotente, não reverte o dark-by-system (bug evitado). `matchMedia` ausente → optional chaining (light + listener no-op). `localStorage` que lança no script → try/catch (no-flash degrada p/ light, sem quebrar). **Nota:** o `ThemeToggle` só está no shell **autenticado**; deslogado o tema **segue o SO via script** (sem toggle manual — toggle público fica p/ depois, fora deste lote).

**Bloqueios/pendências:** **0 mutação externa.** **Validação em browser PENDENTE** (e2e Playwright exige `playwright install chromium` ~200MB + `npm run start`): o no-flash e a ausência de hydration-warning só se confirmam visualmente/no console — a lógica está provada em unit (jsdom executa o script real) e segue o padrão next-themes. **Próximo (F5.4):** lote 3 = auditar/corrigir os contrastes `color-contrast` (incl. os do tema dark agora exposto a deslogados) e remover o filtro do `e2e/a11y.spec.ts`.

---

### Atualizacao incremental - 2026-06-26 (F5.4 lote 1 — a11y) — ✅ Skip-link "Pular para o conteúdo" (WCAG 2.4.1 Bypass Blocks)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 168 files / 1504 pass / 17 skip   (+1 file/+3 testes vs admin #114: 167/1501)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** abre a **F5.4** (`../../board/PLANO-FRONT-FASES-2026-06-25.md` — "Acessibilidade WCAG AA + polish do tema claro/escuro", esforço M, sem dep externa). Inventário de a11y/tema feito no disco antes de tocar código (passo 1 do fluxo). Este **lote 1** fecha o achado de maior valor/risco: o **skip-link** faltante. TDD strict; código só Node/Next.js; **0 mutação externa**.

**Diagnóstico (auditoria F5.4 no disco):** o portal **já tinha** `<main id="main-content">` nos dois ramos do shell (`AuthAwareShell` auth + público), `.sr-only`, landmarks (`role="banner"`/`contentinfo`/`<nav aria-label>`), foco-visível com substituto (`box-shadow` em a/button/input) e e2e axe (`e2e/a11y.spec.ts`). **Faltava o link de bypass** que usa esse `#main-content` → quem navega por teclado era forçado a tabular header+sidebar em toda página (WCAG 2.4.1). Demais achados mapeados p/ próximos lotes: **`color-contrast` está filtrado no e2e** (`a11y.spec.ts` ignora `color-contrast` com nota "revisitar Phase 6 polish") e o **default de tema é `light` hardcoded** (ignora `prefers-color-scheme`, sem no-flash script) — ambos validáveis só em browser (e2e fora dos gates), ficam p/ os lotes 2/3.

**Entregue:**
- **`src/components/SkipLink.tsx`** (NOVO) — Server Component puro: `<a href="#main-content" className="skip-link">Pular para o conteúdo</a>`. Âncora pura (sem JS, funciona pré-hidratação).
- **`src/app/layout.tsx`** — `<SkipLink />` como **primeiro filho do `<body>`** (fora do `<Suspense>` → sempre o 1º tabulável, presente mesmo durante o fallback).
- **`src/components/AuthAwareShell.tsx`** — `tabIndex={-1}` nos **dois** `<main id="main-content">` (foco programático robusto ao chegar pelo skip-link; não entra na ordem de tab).
- **`src/app/globals.css`** — `.skip-link` escondido via `transform: translateY(...)` (mantém focável, ≠ `display:none`), revelado no `:focus`/`:focus-visible` (desliza ao topo, `position: fixed`, `--brand`/`--on-brand` = contraste >12:1 em ambos os temas, `--focus-ring`), `prefers-reduced-motion` desliga a transição, e `.page-frame:focus { outline: none }` (o `<main>` é container, não controle).
- **`src/components/SkipLink.test.tsx`** (NOVO, 3 testes) — role=link + nome acessível, `href="#main-content"`, classe `.skip-link`.

**Review adversarial — 0 bug.** `#main-content` ausente no fallback do Suspense = no-op benigno (transitório; o alvo aparece quando o shell resolve). Sem id duplicado (os dois `<main>` são ramos auth XOR público, nunca coexistem). Escondido por `translateY` (não `display:none`) → permanece tabulável/na árvore de a11y. Testes de página renderizam a página isolada (não via layout) → skip-link não os afeta. Sem teste prévio referenciando layout/AuthAwareShell/main-content (verificado por grep).

**Bloqueios/pendências:** **0 mutação externa** — só working tree (nada deployado). **Próximo (F5.4):** lote 2 = `prefers-color-scheme` como default + no-flash inline script (`suppressHydrationWarning`, padrão next-themes) · lote 3 = auditar/corrigir os contrastes `color-contrast` e remover o filtro do `e2e/a11y.spec.ts`. Ambos pedem validação em browser (e2e).

---

### Atualizacao incremental - 2026-06-26 (F5.3 cont. — admin #114) — ✅ Metadata das 11 rotas admin (template "Admin · %s")

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 167 files / 1501 pass / 17 skip   (+12 testes vs F5.3 parcial: 167/1489)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** fecha o achado **#114** (auditoria Next 16, LOW) — as 11 páginas `admin/*` sem metadata. Completa a cobertura de títulos de aba do portal **inteiro** (dev + admin). TDD; código só Node/Next.js; **0 mutação externa**. (Admin é noindex/robots → puro DX/navegação entre abas admin.)

**Entregue:**
- **`src/app/admin/layout.tsx`** — `export const metadata` com `title: { default: 'Administração — Portal…', template: 'Admin · %s — Portal do Desenvolvedor DASA' }`. O template aplica-se às páginas filhas; quem não tiver título usa o `default`. (O layout segue Server Component async com `getServerSession` — o metadata é export estático independente.)
- **11 páginas admin** — `export const metadata = { title: '<curto>' }` → vira "Admin · `<curto>` — Portal…": Visão geral · Catálogo · Novo item do catálogo · Editar item do catálogo · Configurações · Conteúdo · Novo conteúdo · Editar conteúdo · Partner Access · Platform Sync · Pessoas.
- **`src/app/navigation-metadata.test.ts`** — +12 testes (template do layout + título curto de cada uma das 11 páginas).

**Review:** metadata estático, sem lógica (build-validado). O template do admin sobrescreve o do root só para o subárvore `/admin/*` (correto); páginas não-admin inalteradas.

**Bloqueios/pendências:** **0 mutação externa.** Cobertura de `title` por página = **completa** (dev + admin). openGraph/metadataBase/`robots.index` seguem **gated p/ o cutover PRD**. **Próximo:** F5.4 (acessibilidade WCAG AA + polish de tema) ou itens da matriz de paridade front.

---

### Atualizacao incremental - 2026-06-26 (F5.3 parcial) — ✅ Metadata de navegação (título de aba) nas páginas do desenvolvedor

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 167 files / 1489 pass / 17 skip   (+1 file, +13 testes vs F2.3: 166/1476)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** parte **não-gated** de F5.3 (SEO/metadata) + achados explícitos da `../../board/AUDITORIA-NEXTJS16-2026-06-25.md` (#44/#45/#46 páginas de auth client sem metadata; títulos de aba genéricos). Foco nas páginas **voltadas ao desenvolvedor** (o `admin/*` #114 = LOW, fica para depois). NÃO toca `robots`/`index` (segue noindex proposital em HML) nem openGraph/metadataBase (#115/#120 = gated p/ o cutover). TDD; código só Node/Next.js; **0 mutação externa**.

**Diagnóstico (inventário no disco):** 7 páginas server (dashboard/apps/apps[app]/products/profile/verify-email/reset-password) e 3 páginas client de auth (signin/signup/forgot-password) não exportavam metadata → a aba mostrava o `default` genérico do root layout em todas, indistinguíveis.

**Entregue:**
- **7 páginas server** — `export const metadata: Metadata = { title, description }` (título curto que recebe o template do root `'%s — Portal do Desenvolvedor DASA'`): Painel · Meus apps · Detalhes do app · API Products · Meu perfil · Verificar e-mail · Redefinir senha. Nenhum título inclui "Portal" (evita o duplo-sufixo de marca corrigido no lote-1).
- **3 layouts de segmento** (NOVOS: `signin/layout.tsx`, `signup/layout.tsx`, `forgot-password/layout.tsx`) — Server Components passthrough (`return children`) com `export const metadata` (Entrar · Criar conta · Recuperar senha). Necessário porque `'use client'` não pode exportar metadata (técnica do achado #44/#45/#46). Não alteram o render.
- **`src/app/navigation-metadata.test.ts`** (NOVO, 13 testes via `it.each`) — valida o título de cada uma das 10 páginas/layouts (importa o `metadata` de cada).

**Review:** sem lógica a revisar adversarialmente (metadata estático, validado pelo build). Regressão verificada: layouts passthrough não afetam os testes de página de auth existentes (167 files verdes); títulos sem duplo-sufixo de marca.

**Deferidos (com motivo):** metadata das 11 páginas `admin/*` (#114, LOW — via `admin/layout.tsx` template `Admin · %s`, próximo lote) · openGraph/metadataBase/`robots.index` (#115/#120/#116 — **gated p/ o cutover PRD**, HML é noindex proposital). **Próximo:** metadata do admin (#114) ou itens da matriz de paridade front.

---

### Atualizacao incremental - 2026-06-26 (F2.3) — ✅ Catálogo rico: filtro por product + versão da API no detalhe

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 166 files / 1476 pass / 17 skip   (+7 testes vs F2.4: 166/1469)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** **F2.3** do `../../board/PLANO-FRONT-FASES-2026-06-25.md` (catálogo rico — "filtros expostos por taxonomia/categoria + changelog/versões"). TDD strict; código só Node/Next.js; **0 mutação externa**.

**Diagnóstico (verificado no disco):** a parte "filtros por categoria" já existia (`CatalogBrowser`, front/1-4: busca + chips de categoria). Faltava a faceta **product** e a exposição de **versão**. O `CatalogItemDetail` já trazia `version` (info.version da spec) e `openapi` (versão do formato), mas a página `[slug]` **não os exibia**. **Changelog histórico** = deferido: os version-diffs existem (`platformAudit/versionDiff` da Fase 7) mas são internos do discovery (admin-side, gated) — sem fonte exposta ao dev, não fabricado.

**Entregue:**
- **`src/components/CatalogBrowser.tsx`** — 2ª faceta de filtro **por product** (chips, `role="group"` aria-label "Filtrar por product"), combinada com categoria + busca como **interseção (AND)**. Helper `uniqueSorted` (dedup+sort, reusado por categorias e products). Botão **"Limpar filtros"** (aparece só com filtro ativo; reseta busca+categoria+product — saída óbvia quando a interseção de facetas zera; veio do review). Mensagem de estado vazio atualizada (cita as duas facetas).
- **`src/app/[slug]/page.tsx`** — metadados do detalhe (`<dl className="api-card-meta">`) agora exibem **Versão** (`item.version`) e **Formato** (`OpenAPI {item.openapi}`), condicionais (omitidos quando ausentes — `catalogService` já faz `version || null`).
- **`src/app/globals.css`** — `.catalog-clear` (reset de botão → aparência de link). Os 2 grupos de chips reusam `.catalog-filters`/`.chip` e empilham no `.catalog-toolbar` (flex-column) sem CSS novo.
- **Testes:** `CatalogBrowser.test.tsx` (+5: grupo de product, filtro por product, interseção AND categoria×product, limpar filtros, lista vazia) · `[slug]/page.test.tsx` (+2: exibe versão/formato; omite quando ausentes) · `apis/page.test.tsx` (ajustado: o product agora aparece no card **e** como chip → `getAllByText` + assert do chip).

**Review adversarial (Explore) — 0 bug de corretude.** Confirmados: interseção AND correta, toggle independente das facetas, regressão de categoria intacta, `<>` em `<dl>` produz HTML válido, sem colisão de a11y (grupos com aria-label distintos, "Todas"≠"Todos"). Apontamento MED de UX (faceta presa zerando resultados ao trocar categoria) → mitigado com o **"Limpar filtros"**; LOWs de cobertura (lista vazia, sequência de facetas) → testes adicionados; `&&`+fragmento com string vazia = não-bug (`"" && X`→`""`, React não renderiza; e o serviço já normaliza p/ null).

**Bloqueios/pendências:** **0 mutação externa** — nada deployado (só working tree). **Changelog/versões histórico** deferido (depende dos version-diffs do discovery, gated/admin-side). **Próximo:** itens restantes da matriz de paridade front (`../../board/PARIDADE-FRONT-MATRIZ-2026-06-25.md`) ou F1.5/F2.2 (dependem de backend/ext).

---

### Atualizacao incremental - 2026-06-26 (F2.4) — ✅ bodyHtml sanitizado no detalhe do catálogo (sanitizador HTML próprio anti-XSS)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 166 files / 1469 pass / 17 skip   (+1 file, +45 testes vs lote-3: 165/1424)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** **F2.4** do `../../board/PLANO-FRONT-FASES-2026-06-25.md` (SmartDocs/catálogo) — o gap conhecido "**bodyHtml sanitizado** no detalhe (política de sanitização antes de render)", também listado como MED na reconciliação de front. TDD strict; código só Node/Next.js; **0 mutação externa**.

**Diagnóstico (verificado no disco):** o `getCatalogItemDetail` (`catalogService.ts:316`) já entrega `bodyHtml: doc.body`, e o `CatalogEditor.tsx:90` rotula o campo como **"Descrição (HTML)"** — o admin escreve **HTML cru** (store: `z.string().max(20_000)`, sem sanitização). A página `[slug]/page.tsx` renderizava `summary` mas **não** o `bodyHtml` (deferido nos front/1-4 por falta de política). Como é HTML real (não Markdown), o `renderMarkdown` escape-first **não serve** (escaparia tudo, virando texto literal) → precisava de um **sanitizador HTML** de verdade.

**Entregue:**
- **`src/lib/html/sanitize.ts`** (NOVO) — `sanitizeHtml(html)`, sanitizador **escape-first, allowlist estrita, sem dependência** (espelha o estilo do `markdown/render.ts`). **Seguro por construção:** (1) `stripDangerousBlocks` remove via regex comentários + elementos raw com conteúdo (`script/style/iframe/noscript/template/textarea/title/svg/math/xmp/object/embed`); (2) tokeniza char-a-char com `parseTag` **respeitando aspas** (um `>` dentro de aspas não encerra a tag); (3) re-emite **só** tags da allowlist (`p/br/strong/b/em/i/u/ul/ol/li/h2-h6/a/code/pre/blockquote/hr`), **escapando todo texto**, mantendo **só `href`** em `<a>` validado por **allowlist POSITIVA** (`/`,`#`,`http(s):`,`mailto:` — barra `javascript:`/`data:`/`vbscript:` e variações codificadas/maiúsculas, pois nada fora do permitido passa) + escapado + `rel="noopener noreferrer"`; (4) **fail-safe**: `<` que não inicia tag vira texto escapado, tag não terminada no fim é descartada, tags abertas são fechadas no fim (HTML bem-formado, sem vazamento). Nenhum dado cru da entrada chega ao output — só texto escapado + tags hardcoded + href escapado.
- **`src/lib/html/sanitize.test.ts`** (NOVO, 42 testes) — formatação legítima + vetores de XSS (script/style/iframe/img+onerror/handlers on*/href javascript:·data:·entity-encoded/`>` em atributo/aninhamento cruzado/comentários/tag não terminada) + **prova de segurança via DOM** (`it.each` de 16 payloads: insere o output no jsdom e assegura `querySelectorAll('script,img,svg,iframe,…')`=0 e nenhum atributo `on*`/href executável — simula o re-parse do browser, pega mXSS).
- **`src/app/[slug]/page.tsx`** — calcula `descriptionHtml = sanitizeHtml(item.bodyHtml ?? '')` e, se não-vazio, renderiza uma seção `<article className="api-card"><h2>Descrição</h2><div className="content-prose" dangerouslySetInnerHTML=…></article>` (reusa `.content-prose` do blog/docs). Vazio → seção omitida (sem regressão). +3 testes na página (`[slug]/page.test.tsx`: renderiza formatação, remove script/img/onerror via DOM, omite sem bodyHtml).

**Review adversarial de segurança (Explore, ofensivo) + fuzzing empírico (`tsx`) — 0 bypass.** Rastreamento manual de 6 categorias de vetor (strip bypass, href bypass, injeção de atributo, mXSS, parser confusion, edge cases do parseTag) + 20 payloads rodados no sanitizador real: todos neutralizados. O único "suspeito" do fuzzer (`<<a>img …onerror=…>`) foi **falso positivo** — o `<` vira `&lt;` e `img`/`onerror` ficam como **texto inerte** dentro do `<a>` (sem `<img` real); confirmado pela prova via DOM (0 elementos perigosos). 2 ajustes de TDD durante a implementação (tag não terminada → descarta resto; teste de aspas reescrito para o vetor real de atributo on* separado).

**Bloqueios/pendências:** **0 mutação externa** — nada deployado (só working tree). **Próximo:** F2.3 (filtros expostos por categoria — parcial no `CatalogBrowser` — + changelog/versões) ou outros ❌ da matriz de paridade front.

---

### Atualizacao incremental - 2026-06-26 (auditoria-next16/lote-3) — ✅ #36 Suspense no root layout (auth() fora do bloqueio do TTFB) + X-Accel-Buffering

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 165 files / 1424 pass / 17 skip   (+1 file, +4 testes vs lote-2: 164/1420)
build       ✅ Compiled successfully (standalone) — todas as rotas seguem ƒ (Dynamic), esperado
```

**Escopo:** o achado **#36** (HIGH, perf, `applyRisk=med`) da `../../board/AUDITORIA-NEXTJS16-2026-06-25.md` — o único item arquitetural deferido do lote-2 — mais a parte **não-gated** dos achados de buffering do proxy (#25/#98/#143). TDD onde aplicável; código só Node/Next.js; **0 mutação externa** (só working tree).

**Diagnóstico (verificado no disco + doc Next 16 `streaming.md`):** o `src/app/layout.tsx` era um Server Component **async** que fazia `await auth()` (→`cookies()` + revalidação JWT + query Cloud SQL em prod) no topo, com dois retornos `<html>…</html>` (shell autenticado vs público). Como o layout aguardava antes de retornar, ele **não fazia parte do "static shell"** do Next 16 → o `<html>/<head>/<body>` (com preloads de CSS/fonte + metadata) só era enviado **depois** de a sessão resolver, adiando o TTFB de **toda** rota. O `loading.tsx` raiz nunca cobria essa latência (ele envolve só os `children`, dentro do layout). A estrutura dos dois shells posiciona o `<main>{children}</main>` de formas **diferentes** (autenticado: `flex:1` ao lado da `Sidebar` em `.shell-body`; público: centrado com `content-width` entre navbar e footer) → "fixar children fora do Suspense" exigiria reescrever o CSS dos dois shells (o porquê do `applyRisk=med`). Adotada a alternativa que o próprio achado indica como a mais simples.

**Entregue:**
- **`src/app/layout.tsx`** — voltou a ser **síncrono**: retorna `<html><body><Suspense fallback={<AppShellFallback/>}><AuthAwareShell>{children}</AuthAwareShell></Suspense></body></html>`. Agora `<html>/<head>/<body>` + fallback são o static shell (flush no 1º byte); o shell auth-aware faz streaming quando `auth()` resolve. `metadata`/`Geist` permanecem no layout (metadata resolve antes do stream p/ bots).
- **`src/components/AuthAwareShell.tsx`** (NOVO) — Server Component async com a lógica de shell **movida 1:1** do layout (mesmo `auth()`, mesmo cast de `sessionUser`, `isAuthenticated`/`isAdmin`/`sidebarUser`, mesmos dois branches e markup/classes/aria) — **zero mudança visual**. Preservado `auth()` direto (não troquei a fonte de sessão p/ getServerSession) p/ manter o lote cirúrgico; a dedup de `auth()` via React.cache (#30/#40/#106/#111) fica deferida.
- **`src/components/AppShellFallback.tsx`** (NOVO) + **`.test.tsx`** (4 testes) — fallback neutro do Suspense (faixa de header placeholder + `PageSkeleton`). **Não** recebe/renderiza `children` (evita render duplo + suspensão da página) e **não** revela estado de autenticação (a sessão ainda não existe no static shell). Sem `id="main-content"` (esse é o alvo de a11y do conteúdo real; o fallback é transitório → evita id duplicado).
- **`src/app/globals.css`** — `.app-shell-fallback-bar`/`.app-shell-fallback-brand` (a brand reusa `.skeleton-line` → herda shimmer + `prefers-reduced-motion` + dark do lote-2).
- **`next.config.ts`** (#25/#98/#143, parte não-gated) — `headers()` ganhou um 2º bloco `{ source: "/((?!_next/static|_next/image).*)", headers: [{ key: "X-Accel-Buffering", value: "no" }] }`. Sem isso o Nginx da VM HML bufferiza a resposta inteira e **anula** o streaming (static shell + loading.tsx por segmento). Exclui os assets imutáveis. A diretiva Nginx equivalente (`proxy_buffering off` no `deploy/nginx/devportal-next.conf`) **segue gated** (deploy).

**Review adversarial (Explore) — 0 bug real.** Verificado no disco contra o `git diff` do layout original: markup do shell idêntico campo a campo (sem regressão visual); `children` no boundary correto, fallback sem children (sem render duplo/mismatch de hidratação); `metadata`/`geistSans` intactos, sem import órfão; regex `(?!_next/static|_next/image)` válido em path-to-regexp e aditivo ao bloco `securityHeaders`; CSS herda animação/dark/reduced-motion, `var(--surface)`/`var(--border)` existem; fallback não vaza auth. Único apontamento (qualidade) — `id="main-content"` duplicado entre fallback e shell real — **corrigido** (removido do fallback).

**Deferidos (com motivo):** dedup de `auth()` via React.cache no root layout (#30/#40/#106/#111, perf/med — trocaria a fonte de sessão, fora do escopo cirúrgico do #36) · mesmo padrão de Suspense no `admin/layout.tsx` (já tem `loading.tsx` do lote-2 e está atrás do Suspense do root — ganho marginal) · `proxy_buffering off` no Nginx (#38/#59/#69/#79/#86/#140 — **deploy gated**).

**Bloqueios/pendências:** **0 mutação externa** — nada deployado (só working tree). **Próximo:** F2 (F2.3/F2.4) ou continuar a matriz de paridade front (`../../board/PARIDADE-FRONT-MATRIZ-2026-06-25.md`); ou, num deploy futuro, aplicar `proxy_buffering off` no Nginx para o streaming chegar de fato ao usuário em HML.

---

### Atualizacao incremental - 2026-06-26 (auditoria-next16/lote-2) — ✅ Boundaries por segmento + perf isolados; force-dynamic→ISR provado NÃO-APLICÁVEL

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 164 files / 1420 pass / 17 skip   (+2 testes diretos #35/#39 vs lote-1)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** lote 2 dos achados da `../../board/AUDITORIA-NEXTJS16-2026-06-25.md`. TDD onde aplicável; código só Node/Next.js; **0 mutação externa** (só working tree). O lote 2 mudou de forma com base em **verificação real** (abaixo).

**🔬 Constatação que mudou o plano — force-dynamic→ISR (#6/#7/#15-20/#26/#27) é NÃO-APLICÁVEL:** o `src/app/layout.tsx:43` faz `await auth()` (lê `cookies()`) em TODA request. No Next 16 sem `cacheComponents`/PPR, `cookies()` em qualquer ponto da árvore — inclusive no layout pai — força a rota inteira a `ƒ (Dynamic)`. **Sonda empírica:** troquei `force-dynamic`→`revalidate=60` em `/faq`, buildei → `/faq` continuou **`ƒ`** (idêntico às demais). Logo remover `force-dynamic` das editoriais é **no-op de runtime**; torná-las ISR exigiria tirá-las do layout auth-aware (route group próprio) → **regressão de UX** (usuário logado veria o shell público). A dupla-leitura do store que esses achados também citam **já foi resolvida no lote-1** (React.cache em `getPublishedContent`/`listPublishedContent`). Sonda revertida. **Achados #6/#7/#15-20/#26/#27 marcados não-aplicáveis** (não é dívida — é decisão arquitetural verificada).

**Entregue (o que É aplicável):**
- **Boundaries por segmento (#9/#10/#11):** `src/components/PageSkeleton.tsx` (skeleton shimmer, `role=status`/`aria-busy`, Server Component) + `src/components/SegmentError.tsx` (client, espelha o root `error.tsx` — `unstable_retry`, mensagem sanitizada em prod, retry MANUAL/sem reload) com título/descrição/link de volta contextualizados. **9 `loading.tsx`** (apis, apps, apps/[app], dashboard, products, products/[id], profile, admin, [slug]) e **4 `error.tsx`** (admin→/admin, apis→/, apps→/dashboard, [slug]→/apis). CSS `.skeleton-*` (+shimmer, `prefers-reduced-motion`, dark) em `globals.css`. Puramente aditivo (0 regressão).
- **#35 — duplo parse YAML eliminado** (`src/lib/apiDocsStore.ts`): extraída `qualityFromParsed(parsed, openapiSpec, isPublished)`; `qualityForSpec` delega a ela; `assertPublishable` parseia a spec **1×** e reusa o objeto em `qualityFromParsed` **e** `buildQualityGate(parsed)` (antes: 2× `parseSpecDocument` por save de spec publicada, sobre texto até 4 MiB). TDD: teste conta `parseSpec` via spy delegando ao real (RED 4→GREEN ≤3).
- **#37 — fetches paralelos** (`src/app/apps/page.tsx`): `apps` + `products` (independentes) agora via `Promise.allSettled` (remove 1 RTT do Apigee no happy path). `fetchAvailableProducts` já é graceful (→[]); ordem de invocação preservada (apps→products); estados de erro/404/null idênticos.
- **#39 — waterfall removido** (`src/lib/catalogService.ts` `resolveAccessibleDoc`): antes `getApiDocByIdOrSlug` **+** `loadCatalogIndex` liam `listApiDocsForAdmin` **2×**/request. Agora a checagem de acesso usa `[base.slug]` (o doc já é publicado → `userCanAccessCatalogItem` só consulta o próprio slug + produtos; `resolveForUser` produz a MESMA decisão). TDD: `vi.spyOn(store,'list')` (RED 2→GREEN 1). Semântica de partner-access preservada (admin/bypass, deny, fallback public, produtos).
- **`server-only` (#31-34/#42/#67/#68):** owner liberou instalar a dep `server-only`. `import 'server-only'` em **8 módulos** server-side (`bffClient.ts`, `serverSession.ts`, `usersStore.ts`, `content/store.ts`, `spec/{parse,extract,specMeta,quality}.ts`) → o **build agora falha** se qualquer um vazar para um bundle client (defesa estrutural do vetor `deploy-vm-native-modules`/`mysql2`→`net`). **NÃO** em `markdown/render.ts` (#41 — compartilhado com o `ContentEditor` client). Verificado no disco antes de aplicar: os únicos clients que tocam esses módulos usam `import type` (apagado na compilação); a cadeia `sandbox/*`→`spec/*` não é importada por nenhum client. **Alias de teste:** `vitest.server-only.stub.ts` + alias no `vitest.config.ts` — o pacote lança fora do ambiente `react-server`, então nos testes (jsdom) vira no-op; a proteção real segue no build do Next. `src/auth.ts` não recebeu a guarda diretamente, mas está protegido transitivamente (importa `usersStore`, que tem a guarda).

**Review adversarial (Explore) — 0 bugs reais** nas 4 áreas (verificado no disco): #35 idêntico em spec ausente/malformada/válida; #39 sem mudança de decisão de acesso em nenhum cenário (bypass/deny/public/produtos); #37 ordem/erros preservados + products nunca quebra a página; boundaries com props corretos do Next 16, sanitização em prod, sem XSS, `'use client'` correto.

**Deferidos (com motivo, NÃO neste lote):**
- **nginx `client_max_body_size`/`X-Accel-Buffering`** (#22/#25/#38/#59): config de **deploy gated**.
- **Suspense no root layout / extrair auth()** (#36, `applyRisk=med`): arquitetural; é o que destravaria parcialmente o streaming (mas não o ISR das editoriais — ver acima).
- **`markdown/render.ts` server-only** (#41): **intencionalmente NÃO** — é compartilhado com o `ContentEditor` client (preview ao vivo).

**Bloqueios/pendências:** **0 mutação externa** — nada deployado (só working tree). **Próximo:** #36 (Suspense no layout) · ou continuar F2 (F2.3/F2.4) / matriz de paridade front.

---

### Atualizacao incremental - 2026-06-26 (auditoria-next16/lote-1) — ✅ HIGH de baixo risco da auditoria Next.js 16 aplicados (TDD, gates VERDES)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 164 files / 1405 pass / 17 skip   (+10 testes vs F2.1: 164/1395)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** primeiro lote dos achados **HIGH de baixo risco** (`applyRisk=low`) da `../../board/AUDITORIA-NEXTJS16-2026-06-25.md`. TDD onde aplicável; código só Node/Next.js; **0 mutação externa** (só working tree). Itens deferidos com motivo (abaixo).

**Entregue:**
- **Metadata (#3/#4/#5):** `/` ganhou `export const metadata` (title "Início" + description) · `/apis` ganhou metadata ("Catálogo de APIs") · `/docs` corrigiu o **duplo sufixo de marca** (`'Documentação — Portal…'` → `'Documentação'`; o template do root layout aplica o sufixo — um `title` string sempre recebe o template do pai). +3 testes de metadata.
- **React.cache (dedup por-request) — #2/#8/#12/#13/#28/#29/#65:** `getServerSession` (`src/lib/serverSession.ts`) e `getPublishedContent`/`listPublishedContent` (`src/lib/content/store.ts`) envoltos em `cache(...)` do React → `admin/layout.tsx` + `<RequireAccess>` deduplicam a sessão (2 resoluções/queries → 1 por pageview admin); `generateMetadata`+Page de `/blog/[slug]`/`/docs/[slug]` deduplicam o lookup do store. Fora de render RSC (testes/rotas) o React.cache é **passthrough** (memoiza a promise por args só dentro do mesmo render) — sem mudança de comportamento; build/gates confirmam.
- **N+1 SQL (#21):** `listAll`/`listPendingApproval` (`src/lib/usersStore.ts`) trocaram o loop serial `loadRolesForUid` (1 query por usuário; até 500/100) por **`loadRolesForUids` (uma query `inArray`)** + helper **puro** `groupRolesByUid` (exportado e testado: 'authenticated' primeiro, ignora uid não pedido, lista vazia→Map vazio; paridade exata com o serial). `loadRolesForUid` mantido para os lookups unitários (findById/findByEmail/findByUsername).
- **Catálogo edit via GET direto (#14/#58/#63):** `/admin/catalog/[id]/edit` deixou de baixar a lista inteira + `items.find` → `bffJson('/api/portal/admin/catalog/[id]')` (endpoint individual já existia; mesmo shape, ambos via `toAdminCatalogItem`); 404→`notFound`; **id malformado→`notFound` antes do BFF** (guard `isValidNid`, paridade de UX restaurada no review).
- **partner-access GET try/catch (#23):** o `GET` ganhou try/catch → **502 estruturado** (`{message,requestId}` + `jsonHeaders` no-store) em DB indisponível, espelhando os demais handlers admin. +1 teste de rota.
- **next.config `outputFileTracingIncludes` (#24):** chave `"/**/*"` → `"/**"`. `"/**/*"` (picomatch `{contains:true}`) **NÃO casa rotas de segmento único** (`/`, `/apis`, `/apps`, …) → bindings nativos (`@node-rs/argon2`/`mysql2`/`bcryptjs`/`drizzle-orm`) ficavam fora do `.nft.json` dessas rotas → risco de `MODULE_NOT_FOUND` em HML (Linux). **Verificado pós-build:** os 4 bindings agora constam no `.next/server/app/page.js.nft.json` (rota raiz).
- **useMemo (#1):** `ContentEditor` — `renderMarkdown(body)` agora em `useMemo(…, [body])` (não reparseia o Markdown ao digitar title/slug/summary nem ao alternar loading).

**Review adversarial (Explore) — 1 ajuste aplicado, 2 rejeitados com verificação.** Aplicado: id malformado→`notFound` no edit do catálogo (guard `isValidNid` + teste). Rejeitados: (HIGH alegado "falta ORDER BY nos papéis") = **não-bug** — o `loadRolesForUid` original também não ordenava (sem regressão); React.cache memoiza a *promise*, não compara resultados; `listAll`/`listPendingApproval` **não** são cacheados; papéis são consumidos como conjunto (`.includes('administrator')`) · (early-return de lista vazia em `loadRolesForUids`) = o próprio revisor retratou.

**Deferidos (com motivo, NÃO neste lote):**
- **force-dynamic → ISR/`revalidate`** (#6/#7/#15–#20/#26/#27 — páginas editoriais `/docs`,`/faq`,`/contact`,`/blog`,`/blog/[slug]`,`/docs/[slug]`): muda a semântica de frescor; o correto exige **wiring de `revalidatePath`** nas rotas de mutação do admin de conteúdo. Próximo lote.
- **`server-only`** (#31–#34/#41/#42/#67/#68): exige **instalar a dependência `server-only`** (decisão do owner).
- **nginx `client_max_body_size`/`X-Accel-Buffering`** (#22/#25/#38/#59/#69): config de **deploy gated**.
- **loading.tsx/error.tsx por segmento** (#9/#10/#11) e **Suspense no root layout** (#36, `applyRisk=med`): aditivo/arquitetural, próximo lote.
- **getCurrentUser React.cache** (#30/#40, keyed-por-Request): o cache do `getServerSession` já cobre a dupla-chamada admin.

**Bloqueios/pendências:** **0 mutação externa** — nada deployado (só working tree). **Próximo:** lote 2 da auditoria (force-dynamic→ISR **com** wiring de `revalidatePath`; loading/error boundaries por segmento) **ou** continuar F2 (F2.3/F2.4) / zerar ❌ da matriz de paridade front.

---

### Atualizacao incremental - 2026-06-25 (F2.1 + estudo Next16) — ✅ Viewer OpenAPI completo + 🎓 estudo dirigido Next.js 16

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 164 files / 1395 pass / 17 skip   (+10 testes vs CMS-3: 164/1385)
build       ✅ Compiled successfully (standalone)
```

**F2.1 — Viewer OpenAPI completo** (item da Fase F2 do `../../board/PLANO-FRONT-FASES-2026-06-25.md`; TDD strict; código só Node/Next.js; **0 mutação externa**). Diagnóstico (verificado no disco): o `spec_meta` já era extraído COMPLETO no backend (`src/lib/spec/*` — `SchemaNode` recursivo com `$ref` local resolvido, `tags`, examples, `schemas`, `webhooks`) e `CatalogItemDetail` carrega todo o `SpecMeta`; a página `[slug]` só passava `operations`/`servers`. **O gap era 100% de renderização.**
- **`src/components/ApiSpecViewer.tsx`** (reescrito) — Server Component puro (`<details>` nativo, sem JS de cliente): `SchemaView` recursivo (propriedades campo/tipo/obrigatório/descrição, enum, nullable/deprecated/readOnly/writeOnly, `oneOf`/`anyOf`/`allOf`, itens de array, **guarda `MAX_SCHEMA_DEPTH=8`** contra ciclos/árvores gigantes) · `refName`/`schemaTypeLabel` (`$ref`→nome legível, `array<Pet>`) · **galeria de Modelos** · `ParameterTable` += coluna Tipo + exemplo · request/response com schema + exemplo (`responseExample` op-level só na 1ª 2xx, sem duplicar em 4xx/5xx) · **agrupamento por tag** (ordem da spec → demais alfabéticas → "Sem categoria") + `nav` por âncora; **fallback lista plana** quando nenhuma op tem tag (preserva testes antigos) · **webhooks** reusando o renderer.
- **`src/app/[slug]/page.tsx`** — passa `tags`/`schemas`/`webhooks` ao viewer.
- **`src/components/ApiSpecViewer.test.tsx`** — +10 testes (RED→GREEN): tipo do parâmetro via schema, props do requestBody c/ obrigatoriedade, `$ref` resolvido na resposta, exemplos req/resp, agrupamento+nav por tag, lista plana sem tag, galeria de modelos, enum, webhooks, guarda de profundidade. 15/15.
- **`src/app/globals.css`** — bloco `.spec-tag-nav`/`.spec-tag-group`/`.spec-schema*`/`.spec-response`/`.spec-schemas`/`.spec-webhooks`.

**Review adversarial (Explore):** o "HIGH" alegado (colisão `resp-0`) estava **errado** (o index difere por map), mas o ponto subjacente — statusCode/name **duplicados** em spec não confiável — é válido → **hardening de keys com índice** em respostas/props/modelos/webhooks/parâmetros. Sem `dangerouslySetInnerHTML`; anchors usam índice numérico (não dado da spec); recursão/depth fechada.

**🎓 Estudo dirigido Next.js 16 + auditoria (workflow `nextjs16-especialista`, Sonnet, run `wf_2ee7c679-972`):** 24 dossiês (1 por tópico) lendo os **docs LOCAIS bundled do Next 16 (autoritativo)** + `nextjs.org` (amplitude), marcando **divergências** (proxy.ts vs middleware.ts; `params`/`cookies`/`headers` async; `unstable_rethrow`) → auditoria do nosso `src/` em 14 áreas (perf/correção, evidência `arquivo:linha`, `applyRisk`). **Consolidação no orquestrador via script Python** (`scratchpad/consolidate_nextjs.py`, idempotente, relê o `journal.jsonl` — lição registrada: sem agente único de síntese). Artefatos: **`../../board/NEXTJS16-GUIA-ESPECIALISTA-2026-06-25.md`** (a "skill"/base de conhecimento) + **`../../board/AUDITORIA-NEXTJS16-2026-06-25.md`** (**14/14 áreas · 149 achados / 40 HIGH · 71 MED · 38 LOW** — workflow concluído: 38 agentes, ~3.97M tokens Sonnet). **Nada aplicado** (decisão do owner: aplicar depois, incremental, TDD+gates). Alvos de maior impacto: **62 arquivos `force-dynamic`** (muitos por inércia → estático/ISR/cache), `next/image`/`next/dynamic` subutilizados, duplo YAML parse em `src/lib/apiDocsStore.ts:246`, cobertura fraca de `loading.tsx`/Suspense/error boundaries por segmento.

**Bloqueios/pendências:** **0 mutação externa.** F2.1 **não deployado** (só working tree). Auditoria Next16 com 5/14 áreas a concluir (re-consolidar). **Próximo passo:** (a) aplicar os HIGH de baixo risco da auditoria com TDD (force-dynamic desnecessário em páginas públicas/editoriais; duplo parse; loading/Suspense); (b) continuar F2 (F2.3 filtros/changelog, F2.4 bodyHtml sanitizado) ou outros ❌ da matriz F1–F8.

---

### Atualizacao incremental - 2026-06-25 (CMS-3) — ✅ CMS Increment 3: /docs, /faq, /contact ligados ao content store

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 164 files / 1385 pass / 17 skip   (+1 file, +5 testes vs CMS-2: 163/1380)
build       ✅ Compiled successfully (standalone) — +1 rota dinâmica (/docs/[slug])
```

**Escopo:** o **CMS Increment 3** — ligar as páginas editoriais estáticas `/docs`, `/faq`, `/contact` (e páginas genéricas) ao **mesmo content store Node-owned** (`src/lib/content/store.ts`, types `doc`/`faq`/`page`), reusando o renderer Markdown seguro `src/lib/markdown/render.ts` (CMS-1). Continua o epic de Conteúdo depois da camada admin (CMS-2). TDD strict; código só Node/Next.js; **0 mutação externa** (tabela `content_items` segue gated). Verificação prévia confirmou no disco que só `/blog` + `/blog/[slug]` liam o store; `/docs` (50 linhas), `/faq` (120) e `/contact` (49) eram casca estática **sem nenhuma** referência ao store.

**Entregue** (todas as páginas viraram **Server Components async** que leem o store direto, sem hop HTTP — mesmo padrão do `/blog`):
- **`src/app/docs/page.tsx`** (reescrito) — mantém o onboarding estático (passos + recursos) **e** lista os documentos PUBLICADOS (`listPublishedContent('doc')`) como cards `.api-card` (h3 + summary) → `/docs/[slug]`. Sem docs publicados → só o onboarding (sem regressão). `export const dynamic = 'force-dynamic'`.
- **`src/app/docs/[slug]/page.tsx`** (**NOVO**) — detalhe do documento, espelha `src/app/blog/[slug]/page.tsx`: `isValidContentSlug` (`/^[a-z0-9-]{1,191}$/`) → `notFound` antes do store; `getPublishedContent('doc', slug)`; `renderMarkdown` via `dangerouslySetInnerHTML` (seguro por construção); `generateMetadata` (título do doc / "Documento não encontrado"); link "← Voltar à documentação".
- **`src/app/faq/page.tsx`** (reescrito) — renderiza os itens `faq` PUBLICADOS inline (`feature-card`: h2 = título/pergunta + resposta = Markdown renderizado em `.content-prose`). **Fallback:** sem nenhum publicado, cai no conjunto curado estático (6 perguntas) — sem regressão. Painel "contato" preservado.
- **`src/app/contact/page.tsx`** (reescrito) — renderiza a **página gerenciável** `getPublishedContent('page', 'contact')` quando publicada (título/summary + Markdown); **fallback** ao placeholder estático honesto (aviso SMTP Phase 5). Painel "dúvidas comuns → FAQ" preservado.
- **Testes:** `docs/page.test.tsx` (reescrito, mocka o store; onboarding + lista) · `docs/[slug]/page.test.tsx` (**NOVO**, 5 testes: slug inválido/inexistente/type-correto/render+voltar/metadata) · `faq/page.test.tsx` (reescrito: título + fallback estático ≥5 + store inline) · `contact/page.test.tsx` (reescrito: placeholder vs página gerenciável).

**Decisões de design:**
- **Fallback estático preservado em todos os casos.** Como a tabela `content_items` segue **gated** (sem `DATABASE_URL` degrada p/ in-memory com só o seed `post`), `/docs`/`/faq`/`/contact` continuam úteis **sem nenhum conteúdo cadastrado** — o store é **aditivo**, não regride a UX atual. Sem fallback, prod (sem a tabela) mostraria 3 páginas vazias = regressão.
- **`page` genérica não montou em `/[slug]`** (essa rota já é o detalhe do catálogo) — por isso `/contact` consome a `page` de slug `contact`. Páginas adicionais ficam para um mount dedicado futuro (ex.: `/pages/[slug]`), não necessário neste incremento.
- FAQ/contact: quando há conteúdo publicado, o store **substitui** os defaults estáticos (admin assume o controle); ainda vazio → defaults.

**Review adversarial (Explore) — 0 bug real.** 5 categorias verificadas no disco: (1) XSS — `renderMarkdown` é escape-first (parse no cru, escape na emissão; href validado); `dangerouslySetInnerHTML` seguro por construção em todos os 4 usos. (2) Slug — regex idêntico ao blog, rejeita uppercase/espaço/underscore/vazio; `notFound` antes do store. (3) Sem regressão síncrono→async — `encodeURIComponent` nos links, keys únicas (`doc.id`/`faq.id`/`faq.question`), types corretos ao store. (4) Fallbacks (`length > 0` / null-check) corretos e testados. (5) Tipos `doc`/`faq`/`page` ∈ `ContentType`; `getPublishedContent`/`listPublished` só retornam `status === 'published'`.

**Bloqueios/pendências:** **0 mutação externa.** Tabela `content_items` segue **gated** (só `ensureSchema` + migração `0007` no disco) — admins só publicam docs/faq/pages reais em HML após aplicar a `0007` (decisão do owner). **Próximo passo:** continuar zerando os ❌ da matriz de paridade front (`../../board/PARIDADE-FRONT-MATRIZ-2026-06-25.md`) pela ordem das fases F1–F8 (ex.: F2 SmartDocs completo, ou um mount de páginas genéricas `/pages/[slug]`).

---

### Atualizacao incremental - 2026-06-25 (CMS-2) — ✅ CMS Increment 2: admin CRUD de conteúdo + editor Markdown

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 163 files / 1380 pass / 17 skip   (+7 files, +52 testes vs CMS-1: 156/1328)
build       ✅ Compiled successfully (standalone) — +5 rotas (/admin/content, /admin/content/new, /admin/content/[id]/edit, /api/portal/admin/content, /api/portal/admin/content/[id])
```

**Escopo:** o **CMS Increment 2** — camada admin de CRUD para o conteúdo editorial Node-owned (blog/docs/faq/páginas), reusando o store `src/lib/content/store.ts` e o renderer `src/lib/markdown/render.ts` que já existiam (CMS-1). TDD strict; código só Node/Next.js; **0 mutação externa** (migração `content_items` segue gated). Verificação prévia confirmou no disco que o store tinha CRUD completo mas **não havia nenhuma rota nem tela de conteúdo** — exatamente o gap deste incremento.

**Entregue:**
- **Rotas de API** (padrão das rotas admin: `adminGate` 401/403 · CSRF via `proxy.ts` · `jsonHeaders`/`correlationHeaders` · `ContentStoreError`→statusCode · `checkBodySize` · `auditLog`):
  - `src/app/api/portal/admin/content/route.ts` — `GET` lista (rascunhos+publicados; filtro `?type=` validado→400) + `POST` cria (201; passa `gate.user.id` como autor).
  - `src/app/api/portal/admin/content/[id]/route.ts` — `GET` (inclui rascunho; 404/400/try-catch+storeError) + `PUT` (patch parcial; publicar/despublicar via `status`) + `DELETE` (204 + auditLog).
- **Telas** (Server Component async → `bffJson`; default = `<RequireAccess adminOnly>`; `*Content` named export testado direto):
  - `src/app/admin/content/page.tsx` — lista `.data-table` (título/tipo/status/slug/atualizado/ações) + empty/error states.
  - `src/app/admin/content/new/page.tsx` e `src/app/admin/content/[id]/edit/page.tsx` (carrega o item pelo GET `[id]`; `BffApiError` 404 → `notFound`; demais erros → painel).
- **Componentes client:** `src/components/ContentEditor.tsx` (form create/update + **pré-visualização Markdown ao vivo** via `renderMarkdown` com `dangerouslySetInnerHTML` seguro por construção; `postJson`/`putJson` same-origin+XSRF; tipo só no create; **slug vazio omitido**) · `src/components/ContentActions.tsx` (publicar/despublicar via `PUT {status}` + excluir via `DELETE` com `window.confirm`; `router.refresh()`).
- **Fundação:** `src/lib/validators.ts` (`isValidContentId`/`CONTENT_ID_PATTERN` = UUID/seed, casa varchar(64)) · `src/lib/httpGuards.ts` (`MAX_CONTENT_BODY_BYTES` = **512 KiB** — folga p/ 200k chars pt-BR sem rejeitar legítimo).
- **Wiring:** `src/lib/routePaths.ts` (`adminContent`) · `src/app/admin/page.tsx` (link "Conteúdo") · `src/components/AdminNav.tsx` (item área Conteúdo + quick action "Novo conteúdo") · **`src/lib/adminService.ts:660+` — `getAdminOverview.metrics.contentTotal` agora reflete o conteúdo Node-owned real** (`listContentForAdmin().length`, fail-soft→null; tipo `AdminOverviewMetrics.contentTotal` `null`→`number|null`; nota atualizada).
- **Migração GATED:** `deploy/migrations/0007_content_items.sql` (espelha o `CREATE` do store + Drizzle; `IF NOT EXISTS`; **não aplicada**).
- **CSS:** bloco `.content-editor`/`.content-preview`/`.content-preview-label` em `globals.css` (grid form+preview, colapsa <720px).

**Review adversarial (Explore) — 2 achados reais corrigidos, 8 falsos positivos verificados no disco.**
- **#2 (real, store):** `PUT` com `slug: ''` reescrevia o slug para `"item"` (`slugify('')===''`). Corrigido em `src/lib/content/store.ts` — `update` (InMemory **e** Mysql) trata slug vazio/só-espaços como **no-op** (preserva o atual) + 2 testes em `store.test.ts`.
- **#3 (real, convenção):** a listagem admin trafegava `bodyMarkdown`/`authorId` de cada item. Criado DTO slim `AdminContentListItem` + `toAdminContentListItem` (`store.ts`); a rota `GET` projeta; a página tipa o slim; teste de rota trava `not.toHaveProperty('bodyMarkdown'/'authorId')`. Espelha `AdminUserRow`/`AdminCatalogItem`.
- **Descartados com verificação:** "falta auditLog no DELETE" (existe, `[id]/route.ts:110`) · "GET sem catch" (existe, try/catch+storeError) · XSS no preview (renderMarkdown é escape-first, testado) · id genérico/mensagens PT-vs-EN/race-snapshot (consistentes com o repo ou premissa falsa — o app é pt-BR; o catálogo também devolve "ID invalido" genérico) · patch parcial sem teste (já coberto no route.test + store.test).

**Bloqueios/pendências:** **0 mutação externa.** Tabela `content_items` segue **gated** (só `ensureSchema` + migração `0007` no disco; sem `DATABASE_URL` degrada p/ in-memory com seed). **Próximo passo:** ligar **/docs, /faq, /contact e páginas** ao mesmo content store (reusando `renderMarkdown`), continuando o epic de Conteúdo; depois seguir zerando os ❌ da matriz de paridade.

---

### Atualizacao incremental - 2026-06-25 (paridade-970 + F1.1/F1.3 + CMS-1) — 🗺️ Paridade FRONT completa recurso-por-recurso + construção retomada

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 156 files / 1328 pass / 17 skip   (+5 files vs front/1-4: AppCreateForm, products/[id], markdown/render, content/store, blog/[slug])
build       ✅ Compiled successfully (standalone)
```

**Escopo (diretrizes do owner nesta sessão):** (1) **paridade com TUDO que um Drupal/Apigee Dev Portal padrão tem POR PADRÃO primeiro; customizar depois** (motivo: ~256 recursos faltavam no portal antigo). (2) **Sonnet só para a PESQUISA de paridade** (web: `new.drupal.org/home` + drupal.org + Apigee); **construção é com o DEFAULT (main loop), nunca via agente Sonnet.** (3) frontend no escopo cheio. Tudo **0 mutação externa**, código só Node/Next.js.

**Levantamento de paridade (40 agentes Sonnet):**
- **Inventário exaustivo** — 20 agentes (1 por área do front Drupal) → **970 recursos** recurso-por-recurso em `../../board/PARIDADE-DRUPAL-FRONT-RAW-2026-06-25.md`.
- **Status × nossa front** — 20 agentes leem o inventário + vasculham `src/` e marcam TEMOS/PARCIAL/FALTA/NA → **matriz autoritativa** `../../board/PARIDADE-FRONT-MATRIZ-2026-06-25.md`: **✅86 · 🟡142 · ❌485 · ⬜257 N/A** (paridade aplicável excl. N/A ≈ **12%** → confirma o "~10%" do owner). Fortes: apigee-devportal (✅20), users-accounts, views. Maiores ❌: authoring/CKEditor (57), comments-community (46), search (39), i18n (38), taxonomy (32), moderation (30).
- **Método anti-travamento:** o 1º workflow **travou ~30min** num **agente único de consolidação** (payload gigante + `Write` em background pedindo permissão). Correção: removida a consolidação-por-agente; **o orquestrador consolida via script Python** (lê o JSON de saída do workflow). Workflows de pesquisa **sem** síntese-por-agente. (memória `plano-front-fases`.)
- Docs: `../../board/PLANO-FRONT-FASES-2026-06-25.md` (fases F1–F8) · `PARIDADE-FRONT-DRUPAL-DEFAULT` marcado **supersedido** pela matriz.

**Construído (TDD strict):**
- **F1.1 — criar app na UI** (via 1 agente Sonnet, *antes* da correção de diretriz): `src/components/AppCreateForm.tsx`(+test) — botão antes DESABILITADO vira form real (nome + callback + **checkboxes de produtos**; schema exige ≥1) → `POST /api/portal/apps` (já existia) via `postJson` → sucesso `router.refresh()`. `src/app/apps/page.tsx` busca produtos server-side (graceful→[]) e liga o form. Dobra a parte "produtos ao criar app" da F1.2; a parte "produtos na credencial" foi **dispensada** pelo owner (mantém herança da preferida).
- **F1.3 — detalhe de Product** (default): `src/app/products/[id]/page.tsx`(+test) — reusa a lista filtrada por acesso, acha por id (fora da liberação → `notFound`, sem oráculo); campos ricos (responsável/políticas/quotas/APIs) + CTA criar app. `src/app/products/page.tsx` += link "Ver detalhes" por card (aria-label escopado por id).
- **CMS Increment 1** (default — fundação do epic Conteúdo, escolhido pelo owner):
  - `src/lib/markdown/render.ts`(+test, 18) — renderizador Markdown→HTML **seguro próprio** (escape-first anti-XSS; href validado; sentinela `String.fromCharCode(0)` p/ code spans). **Sem dep nova.** Bug pego pelo teste: escapar antes do parse quebrava blockquote (`>`→`&gt;`) → corrigido (parse no cru, escape na emissão).
  - `src/lib/content/store.ts`(+test, 13) + `src/db/content_schema.ts` — store **Node-owned** `content_items` (page/post/doc/faq, slug único por tipo, draft→published com `publishedAt`): interface + InMemory (seed "bem-vindo") + Mysql (Drizzle, `ensureSchema` CREATE IF NOT EXISTS) + `__setContentStoreForTests` + API pública.
  - **`/blog` deixou de ser casca**: `src/app/blog/page.tsx`(+test reescrito) lista do store; **`src/app/blog/[slug]/page.tsx`**(+test) renderiza Markdown com `dangerouslySetInnerHTML` **seguro por construção** (lint passou). `.content-prose` em `globals.css`. Decisões: conteúdo Node-owned → Server Component lê o store **direto**; formato **Markdown**; o mesmo store servirá docs/faq/contact/páginas.

**Bloqueios/pendências:** **0 mutação externa.** Migração da tabela `content_items` no Cloud SQL **gated** (hoje só `ensureSchema` em código; sem DATABASE_URL degrada p/ in-memory com seed). Analytics/teams/monetização da matriz seguem gated em liberação externa (Apigee runtime).

**Próximo passo:** **CMS Increment 2** — admin de conteúdo (rotas CRUD + `/admin/content` + editor Markdown) p/ criar/editar/publicar; depois ligar **docs/faq/contact/páginas** ao mesmo store. Continuar zerando os ❌ da matriz pela ordem das fases.

---

### Atualizacao incremental - 2026-06-25 (front/1-4) — ✅ Telas que faltavam no FRONT (sandbox try-it, viewer OpenAPI, nav admin Drupal, busca catálogo)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 151 files / 1274 pass / 17 skip   (+5 files, +24 testes vs deploy-hml/100%)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** o owner apontou que o pareamento de funções (fonte de verdade = **documentação OFICIAL do Drupal**: `../../docs/drupal-map.md` / `../../docs/drupal-admin-map.md`, + `../../board/MAPA-PARIDADE-FUNCIONAL-FINAL.md`) foi **mapeado mas não construído no FRONT**. Foco: construir as funções de TELA onde o backend já estava pronto mas a UI faltava. TDD strict, **só Node/Next.js**, **0 mutação externa**. **Correção de premissa:** a fonte NÃO é o React legado `devportal-react` (rejeitado pelo owner) — memória nova `paridade-fonte-doc-oficial-drupal`.

**Diagnóstico (verificado no disco + borda HML, não nos docs):** superfície de rotas local == deploy HML (**64/64**; BUILD_ID deployado `CgvVUDAxVjHjjKZM7X1oK`; smoke borda pública 200 em todas as telas). O gap real era de **UI interativa**.

**Entregue:**
- **Front-1 — Sandbox/try-it** (`src/components/SandboxConsole.tsx` + test): o botão estava `disabled` ("em construção") em `src/app/[slug]/page.tsx`. Agora console real — carrega operações via `GET /api/portal/catalog/{id}`, monta request (método/path/path-params derivados do template/query/headers via editores key-value/body), envia `POST .../sandbox` (`postJson` + XSRF), exibe status/reasonPhrase/destination/headers/body. Backend `runSandbox` já existia.
- **Front-2 — Viewer OpenAPI** (`src/components/ApiSpecViewer.tsx` + test, Server Component): a rota `/api/portal/catalog/slug/[slug]` **já** retornava `CatalogItemDetail` (com `operations`/`servers`) — a página só tipava como slim. Mudado p/ `CatalogItemDetail`; renderiza servidores + operações (`<details>` nativo) com parâmetros/requestBody/respostas/deprecated.
- **Front-3 — Navegação admin (doc oficial Drupal)** (`src/components/AdminNav.tsx` + `AdminBreadcrumb.tsx` + `src/app/admin/layout.tsx` + tests): sidebar colapsável (localStorage) + busca administrativa + quick actions + favoritos (localStorage) + drawers por área (Navigation Module/Gin/Claro) + breadcrumb por contexto. O layout injeta o chrome só p/ admins (`getServerSession`); páginas mantêm `RequireAccess` (defesa em camadas). Tudo que o grep media como ausente (busca/quickAction/favorito/recentActivity/breadcrumb/collapse = 0) passou a existir.
- **Front-4 — Busca/filtro do catálogo** (`src/components/CatalogBrowser.tsx` + test): `/apis` era grid estática (gap explicitamente deferido no código) → busca por nome/resumo/categoria/product + filtro por categoria (chips) + contador + estado vazio. **+ doc de reconciliação** `../../board/RECONCILIACAO-PARIDADE-FRONT-2026-06-25.md`.
- **CSS:** blocos novos em `src/app/globals.css` (sandbox-console; spec-viewer + method badges; admin-shell/admin-nav/breadcrumb + `.sr-only`; catalog-browser/chips).

**Decisões:** (a) Sandbox usa editores key-value genéricos (não depende do shape de `ParameterMeta`). (b) Viewer é Server Component (sem JS de cliente; `<details>` nativo). (c) `bodyHtml` do detalhe **não** renderizado (precisa política de sanitização antes de `dangerouslySetInnerHTML`). (d) `react-hooks/set-state-in-effect` suprimido no `AdminNav` (sync pós-hidratação do localStorage; mesmo precedente do `ThemeToggle`). (e) `window.localStorage` mockado nos testes (jsdom do projeto não fornece).

**Bloqueios:** **0 mutação externa** — as Front 1-4 estão **só no working tree local** (NÃO deployadas). Gaps de front menores remanescentes (na reconciliação): atividade recente no dashboard admin (MED), `bodyHtml` sanitizado (MED), busca em `/apps` e `/products` (LOW), modal de confirmação acessível (LOW). **Próximo livre:** continuar os gaps menores **ou** deploy HML das Front 1-4 (gated) **ou** re-rodar `../../board/_mapa-otimizado.workflow.js` p/ o mapa 100% atualizado.

---

### Atualizacao incremental - 2026-06-25 (deploy-hml/100%) — 🚀 DEPLOY EM HML COM DADOS REAIS + telas/admin/funções 100%

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 146 files / 1250 pass / 17 skip
build       ✅ standalone OK (BUILD_ID CgvVUDAxVjHjjKZM7X1oK)
```

**Escopo:** o owner liberou acesso à VM HML (IAP) + autorizou mutações. Saímos do "0 mutação externa" e levamos o portal do build de **16/jun** para **Fases 1–8 + A1 + admin completo, SEM mock, com dados reais**. **PRD nunca tocado** (a única org Apigee é `prj-apigee-diag-prd`, mas operamos só no env `hml` dela).

**Infra/HML executado (sob confirmação do owner):**
- **Cloud SQL — migrações `0001–0006` aplicadas.** As 4 tabelas Drupal `dasa_platform_*` (177 linhas, design antigo incompatível com o código Node) foram **DROPped + recriadas** com o schema Node (dump defensivo em `/home/slack/_drupal_platform_backup.sql`). Novas: `devportal_user_state` (`0005`, A1), `auth_tokens.user_id`→VARCHAR (`0006`).
- **Apigee HML ativado.** A única org é **`prj-apigee-diag-prd`** com env **`hml`** (5 proxies: token-service, vinc-fhir-delivery, vinc-inbound-api-consent, vinc-interop-api-exams, webplatform-mdi). O projeto `prj-apigee-diag-hml` NÃO tem org própria (404). A SA `sa-application@prj-apigee-diag-hml` recebeu `roles/apigee.developerAdmin` no projeto `prj-apigee-diag-prd` (antes 403/lista vazia). Escrita validada: createDeveloper/App/keys/create + associar-produtos/delete = 201/200 (com cleanup).
- **Deploy** via tarball + swap atômico (`_deploy_a1.sh`) que **injeta os bindings nativos Linux** (argon2/sharp — o standalone do Mac traz binário darwin) copiando do bundle atual + **backup hardlink `.bak-*`** + rollback automático + `systemctl reset-failed` (StartLimitBurst).

**Código (TDD; arquivo:linha):**
- **`src/lib/env.ts:50`** — `APIGEE_ORG` deixou de ser `z.literal('prj-apigee-diag-hml')` (suposição errada que quebrava o boot) → `z.string().min(1)`; `APIGEE_ENV` segue `z.literal('hml')` (salvaguarda).
- **A1 write-side de usuários:** `src/db/schema.ts` (+`devportalUserState`); `src/lib/usersStore.ts` reescrito — 6 writes reais (create/updatePassword/markEmailVerified/updateStatus/listPendingApproval/`tryTransitionStatus` com **CAS atômico em transação**); funções puras `resolvePortalState`/`portalStatusToDrupalStatus`/`toStateRow`; reads com LEFT JOIN; whitelist de roles (`PRIVILEGED_ROLES`) anti-escalation. Estado pending/email_verified vive em `devportal_user_state` (Node-owned; Drupal só tem status 0/1; sincroniza `users_field_data.status`). `register/route.ts` (removido o gate "Phase 6.1"→503) e `confirmService.ts` (`mapConfirmError`: TokenServiceError/UserStoreError→INVALID, infra→UNAVAILABLE).
- **createCredential (contrato Apigee REAL):** `src/lib/apigee.ts` `generateDeveloperAppCredential` (body `{consumerKey,consumerSecret}`) + novo `addApiProductsToDeveloperAppKey` (2º passo `POST .../keys/{key}`); `src/lib/appsService.ts` `createCredentialForUserApp` gera key/secret via `randomBytes`, 2 passos, **rollback** (`deleteDeveloperAppCredential`) se o 2º falhar. **Sem `keyExpiresIn`** (Apigee HML responde 400 `Unknown name`). Memória `apigee-keys-create-contract`.
- **Mailer fail-soft:** `src/lib/mailer/noop.ts` (`NoOpMailer.send`→MailerError NOT_CONFIGURED) + `mailer/index.ts` (prod sem `SMTP_HOST` → NoOpMailer em vez de throw). register/reset/approve já tratam fail-soft (mailQueued=false).
- **Setor admin** (`/admin/users` aprovar/bloquear/desbloquear): `src/app/api/portal/admin/users/[id]/{approve,block,unblock}/route.ts` + `approvalErrorStatus.ts` + `src/components/AdminUserActions.tsx` + `admin/users/page.tsx` (coluna Ações); `adminService.toAdminUserRow` exportado (allowlist, passwordHash não vaza).
- **Revogar credencial:** `src/components/CredentialRevokeButton.tsx` + `apps/[app]/page.tsx` (removido o shell `disabled`).
- **Forms:** `signup/page.tsx` + `forgot-password/page.tsx` ligados (POST register/password-reset + loading/erro/sucesso).
- **Token store uuid:** `src/db/auth_tokens_schema.ts` (`userId` int→varchar 128), `src/lib/tokens/mysql.ts` (removido `parseInt`), `deploy/migrations/0006`.

**Reviews adversariais (subagentes):** **2 HIGH reais corrigidos** — credencial órfã (rollback no 2º passo do createCredential) e CAS sem transação no `tryTransitionStatus`. Falsos positivos verificados (signup loading-race; block-pending pré-existente). **1 bug pré-existente** encontrado no deploy real e corrigido: `MysqlTokenStore` fazia `parseInt(uuid)`=lixo → verify/reset nunca achava o usuário.

**Validações em HML (smoke real):** login real (18 users bcrypt), borda pública 200, **register → 201** (cria usuário real via A1 + mailer fail-soft, mailQueued=false), token grava o **uuid correto** (validado), escrita Apigee 201/200. Recursos de teste limpos (0 resíduo).

**Bloqueio:** **SMTP O365** (externo) — único pendente p/ verify-email/reset/aprovação saírem por e-mail (`office365:587 AUTH` já validado da VM). **Próximo:** setar `SMTP_*` no `/etc/devportal-next/env` quando o admin O365 liberar (NoOpMailer→NodemailerMailer automático); E5 rotacionar `portaldb_user`. Memórias: `apigee-org-hml`, `apigee-keys-create-contract`, `deploy-vm-native-modules`, `token-store-uuid-fix`. Board: `../../board/ANALISE-VM-HML-REMOCAO-MOCKS-2026-06-25.md`.

---

### Atualizacao incremental - 2026-06-25 (telas/3) — ✅ Edição de app (name/callback) — último remanescente da Fase 8 fechado

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 141 files / 1197 pass / 17 skip   (+2 files, +30 testes vs telas/2)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** o **último remanescente da Fase 8** — edição de app (name/callback). **0 mutação externa** (escrita Apigee real segue gated, mesma classe de `createCredential`); TDD strict; código só Node/Next.js. Frontend está no escopo (decisão do owner em telas/1).

**Entregue:**
- **Backend (paridade + correção):** `updateAppForUser` (`appsService.ts`) reescrito — editar o "nome" agora altera o **rótulo de exibição** (atributo `DisplayName`), **não** a identidade do app no Apigee (o path `appNameOrId`, imutável); espelha o round-trip do `createAppForUser` (machineName estável + `DisplayName` no atributo, que é o que `mapDeveloperApp` lê). Mandar `name` tentaria renomear a identidade e o nome editado nem apareceria. Novo helper `upsertDisplayNameAttribute` + **carrega os atributos atuais** (`getDeveloperApp`) e faz upsert — o update do Apigee substitui a lista de atributos, então isso evita apagar o `DisplayName` ao editar só o callback (o load ainda dá 404 limpo cedo se o app não existe).
- **Helper de mutação:** `portalMutation.putJson` (estendeu `send` p/ aceitar `PUT`) + teste.
- **Cobertura de rota (gap fechado):** `api/portal/apps/[app]/route.test.ts` (**NOVO** — a rota GET/PUT/DELETE não tinha NENHUM teste; 20 testes: 401/400/413/400-json/422-validação/422-strict/200/AppsServiceError→status/404/502 + 204 no delete + echo de `x-request-id`).
- **UI:** `components/AppEditForm.tsx` (**NOVO**, client) + teste — botão "Editar" revela form inline (name/callback prefilled), `putJson` same-origin + cookie XSRF, `router.refresh()` no sucesso, feedback de erro do backend (422). Ligado em `apps/[app]/page.tsx` (comentário "shells desabilitados" atualizado; Revogar credencial segue shell).

**Review adversarial (Explore) — 1 HIGH real corrigido, 4 falsos positivos verificados.** **HIGH `APP-EDIT-DISPLAYNAME-LOSS`:** o revisor apontou que editar só o callback (sem nome) com `attributes: undefined` poderia apagar o `DisplayName` sob a semântica replace do Apigee. A correção **primária** sugerida pelo revisor (`attributes: []`) estava **invertida** — array vazio *garantiria* a perda; apliquei a **secundária** (carregar + preservar atributos + upsert), com 2 testes travando o cenário (editar-só-callback preserva; trocar DisplayName preserva outros atributos). Falsos positivos descartados com verificação: double-submit do form (guard `disabled={loading}`), `router.refresh()` pós-sucesso (estado reseta antes), loading preso após 422 (`setLoading(false)` antes do `if(!ok)`), CSRF do `putJson` (defesa primária é `Origin===Host` no `proxy.ts`).

**Bloqueios:** **0 mutação externa.** A escrita real no Apigee HML (rename de DisplayName / callback) segue **gated** — a forma exata do contrato do `Update Developer App` (replace vs merge de attributes/apiProducts) deve ser confirmada contra o Apigee HML antes da 1ª escrita. **Fase 8 = sem remanescentes de código.** O que resta do projeto é ativação/desbloqueio externo (deploy HML das Fases 1–8, SMTP O365, write-side register 503, Apigee write) — tudo sob confirmação do owner.

---

### Atualizacao incremental - 2026-06-25 (telas/2) — ✅ Remanescentes Fase 8: /admin/users + UIs de salvar (config + partner-access)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 139 files / 1167 pass / 17 skip   (+5 files, +27 testes vs telas/1)
build       ✅ Compiled successfully (standalone; +1 página /admin/users + 1 rota)
```

**Escopo:** 2 dos 3 **remanescentes da Fase 8** (escolha do owner: "remanescentes de UI"). **0 mutação externa.** TDD strict; código só Node/Next.js. Padrão reusado: Server Component async → `bffJson` (admin-gated) → render + `<RequireAccess adminOnly>`; mutação = client component com `postJson` (same-origin + cookie XSRF) + `router.refresh()`.

**Entregue:**
- **`/admin/users` (people inventory):** serviço `getAdminUsers()` + DTO seguro `AdminUserRow`/`AdminUsersResponse` + helpers `deriveDisplayName`/`toAdminUserRow` (`adminService.ts` — **allowlist explícito, nunca serializa `passwordHash`**; lê `usersStore.listAll`) · rota `GET /api/portal/admin/users` (`route.ts`+`route.test.ts`, espelha `overview`) · página `/admin/users` (`page.tsx`+`page.test.tsx`, tabela read-only uid/nome/email/papéis/status/verificado/cadastro) · seção `admin-users` em `adminSections()` (19→20, pesos renumerados 14→19; testes ajustados) · `routePaths.adminUsers` · link "Pessoas" em `admin/page.tsx` · estilo `.data-table` em `globals.css`.
- **UI de salvar account-settings:** `components/AccountSettingsForm.tsx`+test (client → `POST /api/portal/admin/modules` envelope `{accountSettings}`; select de modo + checkboxes verify/notify; sucesso→`refresh`, 422→mensagem do backend). Embutido em `admin/config/page.tsx` (leitura preservada).
- **UI de salvar partner-access:** `components/PartnerAccessEditor.tsx`+test (client → `POST /api/portal/admin/partner-access` envelope `{config}`; editor JSON, parse no client + validação Zod canônica no backend → 422 com erros de campo). Embutido em `admin/partner-access/page.tsx` (matriz de leitura preservada).
- **Gap pré-existente fechado:** `api/portal/admin/partner-access/route.test.ts` (NOVO — a rota POST/GET não tinha teste; 8 testes: 401/403/200/422/400/500 + envelope + audit).

**Fix de boundary (build):** `AccountSettingsForm` importava o **valor** `REGISTRATION_MODES` de `adminSettingsStore` → puxava `@/db`/`mysql2` (`net`) pro bundle client → build quebrou. Corrigido: `import type` (apagado na compilação) + lista local `MODE_OPTIONS`. `PartnerAccessEditor` já usava só `import type { PartnerAccessConfig }`.

**Review adversarial (Explore) — 0 bug real novo.** Rodada 1 (/admin/users): 0 bugs (passwordHash não vaza — allowlist + teste `.not.toContain`; rota admin-gated antes da leitura; `deriveDisplayName` sem crash). Rodada 2 (UIs de salvar): **2 HIGH = falsos positivos verificados no disco** (alegou botão preso em loading após 422, mas `setLoading(false)` é chamado na linha **anterior** ao `if(!ok)` — `AccountSettingsForm.tsx:48`, `PartnerAccessEditor.tsx:40`); MED tratados (route.test.ts criado + 2 testes de erro reforçados com `not.toBeDisabled()`). Casamento de contrato/CSRF/XSRF/sem vazamento confirmados.

**Testes de página ajustados:** `admin/config/page.test.tsx` e `admin/partner-access/page.test.tsx` agora mockam `next/navigation` (passaram a renderizar um client component que usa `useRouter`). Nota técnica: `userEvent.type` interpreta `{` como tecla especial — o teste de JSON inválido usa string sem chave.

**Bloqueios:** **0 mutação externa.** As UIs de salvar só persistem de fato em HML quando a infra das Fases 6-7 for ativada (migração `0003`/`0004` no Cloud SQL); sem `DATABASE_URL` o store degrada para in-memory. **Remanescente Fase 8 restante:** **edição de app (name/callback)** — envolve **escrita no Apigee** (gated, mesma classe de `createCredential`). **Nada das Fases 1–8 está em HML** (build de 16/jun).

---

### Atualizacao incremental - 2026-06-25 (telas) — ✅ FASE 8 (lotes A–D) — telas faltantes + fluxos, TDD

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 134 files / 1140 pass / 17 skip   (+15 files, +69 testes vs Fase 7)
build       ✅ Compiled successfully (standalone; +9 rotas/páginas)
```

**Escopo:** as telas/fluxos da **Fase 8** do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`. ⚠️ **Mudança de escopo:** o owner escolheu seguir pela Fase 8 → **frontend voltou ao escopo** (antes era backend-only; memória `scope-backend-only` atualizada). Padrão: Server Component async → `bffJson` → render (`Content` testado direto + `<RequireAccess adminOnly>`); mutações = client components com `fetch` same-origin + cookie XSRF.

**Entregue:**
- **Lote A — telas admin read-only:** `/admin/platform-sync` (métricas/drift/quality-gates/auditoria) + `/admin/config` (account-settings: registrationMode/verifyMail/notify). Consomem rotas que já existiam.
- **Lote B — UIs de mutação (client):** helper `src/lib/portalMutation.ts` (`postJson`/`deleteJson` + `xsrfHeaders` lê cookie) · `PlatformSyncActions` (discovery dry-run + reconcile, na página platform-sync) · `AppActions` (`CredentialCreateButton` + `AppDeleteButton` com confirm, ligados em `/apps/[app]` — removidos os shells) · `CatalogEditor` (create/update; **update é patch parcial** — body/spec só vão se preenchidos, o backend faz merge) + páginas `/admin/catalog/new` e `/admin/catalog/[id]/edit` + links de nav no admin/catalog.
- **Lote C — auth + docs:** `confirmService.ts` (`confirmEmailVerification`/`confirmPasswordReset`) + rotas `POST /api/auth/verify-email` e `/api/auth/reset-password` (guard de origem + gated 503) + páginas `/verify-email` (auto-verifica via `VerifyEmailClient`) e `/reset-password` (`ResetPasswordForm`) + `/docs` (estática). `peekToken` novo no token service (valida sem consumir).
- **Lote D — perfil:** `getProfile` enriquecido — `uid` numérico, `username`/`firstName`/`lastName` reais (do `CurrentUser` da Fase 3), `displayName` derivado, `developerId` do Apigee (graceful → null), `partnerAccess` com os catalog slugs reais.

**Review adversarial (Explore) — 2 HIGH reais corrigidos, 5 falsos positivos verificados.** Corrigidos: **(HIGH T1)** o token era consumido (`markUsed`) **antes** do write; se o write falha (503 gated/transitório) o token era queimado e a re-tentativa virava "link inválido" → agora **valida (`peekToken`) → escreve → consome só no sucesso** (+2 testes) · **(HIGH T2)** `/api/auth/verify-email|reset-password` não passam pelo proxy → adicionado **guard same-origin** (`isCrossSite`/`isSameOrigin`, padrão do logout; 403 cross-site, +2 testes). Falsos positivos: patch parcial do `CatalogEditor` (o backend `updateApiDocForAdmin` faz merge — omitir campo preserva), cleanup do `useEffect` do verify (flag `active` correta), double-click (guard `disabled={loading}` é o padrão e o `userEvent` o respeita), validação client-only (o backend revalida), targetId (encode + validação no backend).

**Bloqueios:** **0 mutação externa.** As páginas `/verify-email`/`/reset-password` e a criação de credencial **só completam end-to-end quando a Fase 5 destravar** (write-side register 503 + SMTP O365) e o Apigee write for liberado — até lá as rotas devolvem 503/erro limpos (os links não dão mais 404). **Remanescentes da Fase 8** (não no plano de 4 lotes desta sessão): UI de *salvar* account-settings/partner-access (as telas de leitura existem; o save é form a fazer), `/admin/users` (people; `usersStore.listAll` pronto, falta rota+página), edição de app (name/callback), `/design-system`/`/states` (internos, defer). **Nada das Fases 1–8 está deployado em HML** (build de 16/jun) — ativar exige migrações `0001–0004` + build + deploy (gated).

---

### Atualizacao incremental - 2026-06-25 — ✅ FASE 7 COMPLETA (plataforma não-HTTP) — 34/34, TDD + mocks, 0 mutação externa

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 119 files / 1071 pass / 17 skip   (+8 files, +44 testes vs Fase 6)
build       ✅ Compiled successfully (standalone)
```

**Escopo:** os 34 itens da **Fase 7** do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`. Otimização aplicada: gap-audit cortou o trabalho real para **~16 itens** (os outros ~17 já estavam no cluster da Fase 6 — não re-implementados). Backend-only, **código Node/Next.js puro** (0 refs PHP/Drupal/React no código novo; Drupal = só especificação). **TDD strict; DDL/systemd/runtime gated — 0 mutação externa.**

**Entregue (delta da Fase 7):**
- **Redação/auditoria de credencial (#1/#4):** `platformAudit/credentialPayload.ts` (`safeCredentialPayload` — consumerKey→sha256 + preview `4…4`; segredo nunca entra; `expiresAt` coagido) + `credentialSync.ts` (`reconcileCredentialSnapshots` via `persistCredentialSnapshot`, upsert idempotente; fonte injetável, default vazio pois a enumeração Apigee é gated).
- **Version diffs (#6/#25):** `platformAudit/operationSnapshotStore.ts` (fingerprint estável por operação + `diffOperationFingerprints` added/removed/changed + store InMemory/Mysql + tabela `dasa_platform_operation_snapshot`) + `versionDiff.ts` (`reconcileVersionDiffs` — só persiste diff quando o conjunto muda; first-seen=added; atualiza snapshot).
- **Enforce de publicação (#2/#31):** `platformAudit/enforce.ts` (`enforcePublishedQualityGates` — despublica em lote APIs publicadas que reprovam o gate via `updateApiDocForAdmin({isPublished:false})` + registra bloqueio). **Decisão de paridade #31:** mantido o `assertPublishable`→**422 + record** no caminho per-save (UX clara) em vez de downgrade-silencioso a rascunho; o auto-unpublish fica no enforce de auditoria. Flipável se o owner quiser o publish-as-draft exato do portal.
- **STATE durável (#11/#18/#19/#24):** `platformState/store.ts` (KV genérico Node-owned + tabela `dasa_platform_state`) + `discoveryState.ts` (automation config + `updateDiscoveryAutomationAfterRun` + registry + schema-ready). Ligados (fail-soft) na `automation.ts`.
- **Histórico DB-backed (#33/#34):** `platformSyncAuditStore.ts` convertido de array in-memory → store async (InMemory/Mysql + tabela `dasa_platform_sync_discovery_history`, poda `COALESCE(MAX(seq),0)-20`, durability dinâmica).
- **Lock de fila (#13):** `platformDiscovery/worker.ts` `enqueueDiscoverySyncThrottled` (`acquireLock` como janela de throttle — TTL=900s, **não libera no sucesso**; **libera no erro** para não queimar a janela). Rota cron usa o throttled e ainda drena a fila.
- **Inventário/registro (#10/#17/#23/#28):** `usersStore.listAll` (uid>0, ASC — leitura real, reads não-bloqueados) · `apigee.createDeveloper` (POST `.../developers`, mock) + `auth/apigeeProvision.ts` (`provisionApigeeDeveloper` fail-soft; ordem dos hooks de presave #28 documentada) · `auth/usernameNormalize.ts` (`normalizeUsername` — descarta `email_registration_`, deriva do email) ligado no `createUser`.
- **Artefatos gated:** `deploy/migrations/0004_phase7_platform_state.sql` (3 tabelas `CREATE IF NOT EXISTS`). Não aplicada.

**Refactor (sem ciclo):** `recordQualityGatePublicationBlock` + tipo movidos de `reconcile.ts` → `publicationBlock.ts` (reexportados por compat) para o `enforce` consumir sem criar ciclo `reconcile↔enforce`. `reconcile.ts` += `versionDiffs/credentialSnapshots/enforcedUnpublished` no summary; enforce é **opt-in** (`deps.enforce.enabled`, default off — um reconcile de admin não despublica por baixo; o cron liga).

**Review adversarial (Explore) — 2 fixes aplicados, 3 falsos positivos verificados.** Aplicados: **(MED)** `enqueueDiscoverySyncThrottled` libera o lock se o enqueue lança (+teste); **(LOW)** `COALESCE(MAX(seq),0)` na poda do histórico (defensivo). Descartados com verificação: vazamento de segredo via `stableChecksum` (não existe `consumerSecret` em `RawCredential`; sempre usa `safe`), "snapshot regravado sem diff" (o `continue` pula o save quando o checksum é igual; checksum diferente ⟺ diff não-vazio salvo first-seen-vazio intencional), "config resetada no update" (`{...current}` já preserva; premissa de deleção externa contrived).

**Bloqueios:** **0 mutação externa.** Para ativar em HML (sob confirmação do owner): aplicar `0004` no Cloud SQL; a enumeração de credenciais (snapshots) e o `createDeveloper`/provision de signup seguem gated (Apigee write + register write-side 503). **Fase 7 = COMPLETA (34/34).** **Próximo livre:** Fase 8 (fluxos de tela) **ou** ativar a infra das Fases 6-7 em HML (gated). Fase 5 (cadastro/aprovação) segue ⛔ bloqueada (write-side + SMTP O365).

---

### Atualizacao incremental - 2026-06-24 (noite/2) — 🔎 FASE 7 (plataforma não-HTTP): gap-audit de início

> ⚠️ **Gates NÃO rodados nesta sessão** — começou com `/clear` + gap-audit (só leitura). Último run verde permanece o da Fase 6: typecheck 0 · lint 0 · test **111 files / 1027 pass / 17 skip** · build OK. Nenhum código alterado ainda; **0 mutação externa**.

**Objetivo:** executar a **Fase 7** (34 itens / 26 HIGH do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`) em TDD strict até fechar tudo, com a otimização central de **não re-implementar o que a Fase 6 já entregou** (regra do `CLAUDE.md`: confirmar onde já existe código equivalente, não duplicar).

**Gap-audit (estado REAL no disco, verificado por leitura — não pelos docs):** ~17/34 já prontos; ~16 são gap real.

**JÁ PRONTOS (não tocar):** `ensureSchema` (#3) · `insertEvent` + tabela `dasa_platform_audit_event` (#5/#21) · `reconcilePlatformAudit` (#7) + rota `audit/reconcile` (#8) · `syncActiveAlert` + tabela `active_alert` (#9/#20) · cron `/api/internal/discovery-cron` + systemd gated (#12) · run-lock `LOCK_DISCOVERY_RUN` (#14) · fila `dasa_portal_discovery_queue` + store (#15) · worker `runDiscoveryWorker` (#16) · `stableChecksum` (#22) · tabela `credential_snapshot` + `persistCredentialSnapshot` (#26) · tabela `version_diff` (só a tabela, #27) · rota discovery dry-run/apply (#29) · `runPlatformDiscoveryAutomation` sob lock (#30) · rota platform-sync GET (#32).

**GAP REAL (a implementar — TDD + mocks + DDL gated):**
- **Reconciliação/auditoria (lógica que falta):** `safeCredentialPayload` (redação consumerKey→hash/preview, #1) · **enforce** de despublicação automática de APIs publicadas que reprovam o gate (#2) · **wiring** de credential snapshots no reconcile (#4 — método existe, ninguém chama) · **version diffs**: método de store + cálculo no reconcile (#6) apoiado em **operation snapshot** (#25) — a tabela `version_diff` existe mas a lógica não.
- **Estado/persistência durável (Node-owned, padrão `store.ts` já estabelecido):** automation state update (#11) + STATE automation config (#18) + STATE registry (#19) + STATE schema-ready (#24) + STATE operation snapshot (#25) + **histórico de discovery DB-backed** (#33/#34 — hoje array in-memory `entries[]` em `src/lib/platformSyncAuditStore.ts`, `MAX_HISTORY=20`).
- **Locks/fila:** `LOCK_DISCOVERY_QUEUE` (lock de enfileiramento, distinto do run-lock; #13).
- **Inventário/registro:** `usersStore.listAll` (developer inventory, #10 — hoje só `listPendingApproval`) · `createDeveloper` org-level no Apigee (provisionar developer no signup, #17 — mock; register write-side segue 503) · `normalizeUsername` em `createUser` (user_presave, #23) · ordem dos hooks de presave (#28, decisão/doc).
- **Hook entity_presave (#31):** hoje `assertPublishable` lança 422 e a rota registra o bloqueio (`recordQualityGatePublicationBlock`, fail-soft). Falta o ramo "publicar o resto como rascunho (`isPublished:false`) em vez de lançar" — verificar/decidir paridade.

**Artefatos gated previstos:** estender `deploy/migrations/0003` (ou novo `0004`) com `dasa_platform_operation_snapshot` + `platform_discovery_history` + `platform_discovery_automation`/`registry` + `platform_audit_schema_status` (todas `CREATE TABLE IF NOT EXISTS`); nenhuma aplicada sem confirmação do owner.

**Próximo passo:** implementar o delta em TDD strict (RED→GREEN→refactor), batendo por módulo compartilhado (audit/reconcile · platformDiscovery · usersStore/userService · apigee), com 1 rodada de gates verde no fim + review adversarial. **0 mutação externa**; DDL/systemd/runtime seguem gated.

---

### Atualizacao incremental - 2026-06-24 (noite) — ✅ FASE 6 COMPLETA (tela de admin + cluster de infra, código+TDD com mocks)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 111 files / 1027 pass / 17 skip   (+15 files, +86 testes vs tarde/6)
build       ✅ standalone OK (+5 rotas novas)
```

**Escopo:** os 30 itens da **Fase 6** do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`. Decisão do owner nesta sessão: **(1)** o cluster de infra (audit/discovery/cron/fila/persistência) entra como **código+TDD com mocks agora** — 0 mutação externa; DDL/discovery-runtime/deploy systemd ficam **gated**; **(2)** os account-settings de aprovação persistem em **tabela Cloud SQL durável**. Backend-only, **código Node/Next.js puro** (módulo Drupal só como especificação; 0 refs PHP/Drupal/React no código novo).

**Já-prontos herdados da Fase 1 (verificados no disco):** `ADMIN-CATALOG-CREATE/UPDATE` (rotas POST), `ADMIN-QGATE-PUBLISH-GUARD-HOOK` (`assertPublishable`+`buildQualityGate`→422), `ADMIN-QGATE-BUILD`, `ADMIN-OVERVIEW-CATALOG-COVERAGE`, `ADMIN-CATALOG-SPEC-VALIDATION`.

**Entregue nesta sessão:**
- **Rotas novas:** `GET /admin/platform-sync` + `POST .../discovery` (dry-run; **apply→409**) — services já existiam, faltavam rotas · `POST .../audit/reconcile` · `GET/POST /admin/modules` (account-settings; módulos Drupal = out-of-scope documentado) · `POST /api/internal/discovery-cron` (token compartilhado, sem sessão admin).
- **`src/lib/adminService.ts`:** `getAdminOverview` += `sections` (19 seções estáticas Portal/Auth/Admin/Backend) + `contentTypes:[]` + `enabledModules` (capacidades Node) · `getAdminPartnerAccess` agora resolve **pending approvals** reais (`usersStore.listPendingApproval` + `resolveForUser`) + **hydrate** durável · `getAdminPlatformSync.audit` ligado ao **payload persistido** (4 tabelas) · `saveAdminPartnerAccessAction` **durável** (Cloud SQL).
- **Stores Node-owned** (todos: interface + `InMemory` + `Mysql` + `ensureSchema` idempotente CREATE-IF-NOT-EXISTS + `__setForTests`): `adminSettingsStore` (account-settings singleton) · `platformAudit/store` (4 tabelas `dasa_platform_*` + upsert por chave preservando first-seen/detected + `resolveAlertsExcept`) + `reconcile` (`reconcilePlatformAudit` + `recordQualityGatePublicationBlock`) + `publicationBlock` (ligado no 422 das rotas de catálogo, **fail-soft**) · `partnerAccess/store` (config singleton durável) · `discovery_queue`.
- **`src/lib/platformDiscovery/`:** `discoveryJob` (read-only Apigee via ADC, **cliente injetável**, graceful) · `lock` (TTL in-memory, ownership por token) · `queue` (claim atômico `FOR UPDATE SKIP LOCKED`) · `automation` (`runPlatformDiscoveryAutomation` sob run-lock + createDraftDocs **opt-in**) · `worker` (drena fila; **createDraftDocs default FALSE** → cron não muta o catálogo). `apigee.ts` += `listApiProxyNames/listEnvironmentNames/listApiDeployments` (read-only).
- **Artefatos de deploy GATED (não aplicados):** `deploy/migrations/0003_phase6_admin_audit.sql` (admin_settings + 4 `dasa_platform_*` + discovery_queue + partner_access_config) · `deploy/systemd/devportal-discovery.{service,timer}` · env `DISCOVERY_CRON_TOKEN` (≥32 chars).

**Review adversarial (Explore) — 2 hardening aplicados, restante falsos positivos verificados.** Aplicados: **(MED)** `DISCOVERY_CRON_TOKEN` agora exige **≥32 chars** no schema do env (entropia) · **(MED)** `extractAffectedRows` robusto a `[ResultSetHeader]`/objeto direto em `resolveAlertsExcept`. Descartados com verificação: `claimNext` é **atômico** (tudo em `getDb().transaction()` → rollback em erro, nunca meio-estado) · `firstSeen`/`firstDetected` **preservados por design** (omitidos do `onDuplicateKeyUpdate.set`) · **sem vazamento de `consumerSecret`** (snapshot usa `consumerKeyHash`; nenhum consumidor passa secret) · `stableChecksum` determinístico p/ o input controlado · fail-soft do `hydrate` intencional · lock ownership correto.

**Bloqueios/gating:** **0 mutação externa** nesta sessão. Para ativar em HML (sob confirmação do owner): aplicar a migração `0003` no Cloud SQL; rodar discovery real exige ADC/runtime no Apigee (read-only); o cron exige instalar o systemd timer + setar `DISCOVERY_CRON_TOKEN`. **Fase 7 (plataforma não-HTTP)** fica majoritariamente coberta por este cluster (audit/discovery/queue/cron) em código+mock. **Próximo livre:** Fase 8 (fluxos de tela) **ou** ativar a infra da Fase 6 em HML (gated). Fase 5 (cadastro/aprovação) segue ⛔ bloqueada (write-side register 503 + SMTP O365).

---

### Atualizacao incremental - 2026-06-24 (tarde/6) — ✅ FASE 4 COMPLETA (8/8) — 5 itens MED/LOW finais

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 96 files / 941 pass / 17 skip   (+1 file, +18 testes vs tarde/5)
build       ✅ standalone OK
```

**Escopo:** os **5 itens MED/LOW restantes** da Fase 4 do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md` — fecha a fase em **8/8**. Backend-only, **código Node/Next.js puro** (módulo Drupal lido só como especificação; 0 refs PHP/Drupal/React no código novo). **TDD strict; Apigee mockado — nenhuma mutação externa.**

- **`CRED-MAP-SHAPE` — `src/lib/appsService.ts`:** `AppCredential.expiresAt` mudou de string ISO para **`number | null`** (inteiro de **segundos Unix**, paridade com o contrato do portal). Novo `timestampToUnixSeconds` (ms→`Math.floor(ms/1000)`; `-1`/`0`/ausente/malformado **e** resultado sub-segundo → `null` — nunca emite o ambíguo `0`). Consumidor `src/app/apps/[app]/page.tsx` ganhou `formatExpiry` (segundos→data ISO curta; null→"sem expiração").
- **`APPS-CREATE-MACHINENAME-DERIVE` — `src/lib/appsService.ts`:** `deriveAppMachineName(displayName)` (trim→lowercase→`[^a-z0-9]+`→`-`→tira hífens das pontas→`slice(0,128)`). `createAppForUser` envia `name`=machineName ao Apigee + atributo **`DisplayName`**=nome original; **422** se o machineName derivar vazio (ex.: nome só de símbolos). `mapDeveloperApp` lê o atributo `DisplayName` (via `attributeValue`) para o nome de exibição — round-trip machineName↔displayName.
- **`CRED-HAS-CHECK` + `APPS-OWNERSHIP-GUARD` — `src/lib/appsService.ts`:** `hasCredential(app, consumerKey)` (some por key exata) + `assertOwnsCredential` (carrega o app via `getAppForUser`, cujo path do Apigee usa o e-mail do user → só apps que ele possui; **404 AppsServiceError** se a key não está no app). Plugado em `revokeCredentialForUserApp`/`deleteCredentialForUserApp` → 404 limpo e antecipado + guard explícito de posse por cima do isolamento de path. Rotas `.../credentials/[key]/revoke/route.ts` e `.../[key]/route.ts` agora mapeiam `AppsServiceError`→statusCode (espelhando a rota POST credentials). +1 arquivo de teste de rota (`revoke/route.test.ts`).
- **`APPS-RESPONSE-XSRF-NOSTORE` — `src/lib/responseHeaders.ts`:** `jsonHeadersWithXsrf(requestId, request)` (no-store + x-request-id + **Set-Cookie XSRF-TOKEN** reemitido; `requestIsSecure` honra `x-forwarded-proto` atrás do reverse proxy). Aplicado nas respostas 200/201 de `apps/route.ts` (GET+POST), `apps/[app]/credentials/route.ts` (GET+POST) e `.../revoke/route.ts` (200). O `no-store` já vinha de `jsonHeaders`; o delta é o cookie XSRF (mesmo padrão já aprovado do sandbox; defesa primária de CSRF segue `Origin===Host`).

**Review adversarial (Explore) — 1 hardening aplicado, 5 descartados com verificação.** Aplicado: **EXPIRESAT-EDGE** — `timestampToUnixSeconds` para `"999"` (sub-segundo) retornava `0` (ambíguo); agora `null` (+1 teste travando o contrato "inteiro positivo ou null"). Descartados verificando caso a caso: **REGEX-MISMATCH** (colisão de machineName → 409 limpo da rota, é o modelo de identidade derivada; derivação vazia já tem guard 422); **XSRF-TOKEN-REGEN** (token novo por resposta = padrão já aprovado do sandbox; não há validação server-side de token hoje, CSRF é `Origin===Host` → nenhum 403); **TOCTOU-OWNERSHIP** (corrida benigna — key sumindo entre check e revoke vira 404 correto; a "otimização" perderia o guard explícito que é o próprio item); **SECRET-LEAK-INDIRECT** (teórico + pré-existente; rotas logam só `err.message`+status, `mapCredential` nunca serializa o secret); **XSRF-201** (falso positivo do próprio agente). Nenhum vazamento de `consumerSecret`.

**Bloqueios:** a **escrita real no Apigee HML** segue **não confirmada** (runtime/deploy gated; confirmar a forma do contrato `keys/create` antes da 1ª escrita) — herdado do núcleo (tarde/5). **Fase 4 = COMPLETA.** **Próximo livre:** Fase 6 (tela de admin, 30 itens / 10 HIGH — escopo ampliado pelo owner) **ou** Fase 8 (fluxos de tela & remanescentes). Fase 5 (cadastro/aprovação) segue ⛔ bloqueada por write-side do register (503) + SMTP O365. Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-24 (tarde/5) — ✅ FASE 4 (núcleo) — createCredential (gap nº1)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 95 files / 923 pass / 17 skip   (+1 file, +29 testes vs tarde/4)
build       ✅ standalone OK (rota credentials POST compilada)
```

**Escopo:** o **núcleo da Fase 4** do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md` — `CRED-CREATE` + `CRED-PREFERRED-SELECT` + `APPS-CREATE-SUPPORT-PRODUCTS`. Backend-only, código **Node/Next.js puro** (módulo Drupal lido só como especificação do contrato; 0 refs PHP/Drupal/React no código novo). **TDD; Apigee mockado — nenhuma mutação externa** (a escrita real no Apigee HML só ocorre em runtime/deploy, que exige confirmação do owner; ainda **não liberada/confirmada**).

- **`src/lib/apigee.ts` — `generateDeveloperAppCredential(email, app, body)` (NOVO):** gera credencial nova num app existente via `POST .../developers/{email}/apps/{app}/keys/create` com body `{apiProducts, scopes?, keyExpiresIn?}` (chave/segredo gerados pelo Apigee). Usa `apigeeMutate` (retry 429/503). +3 testes (URL/encoding/body/retry).
- **`src/lib/appsService.ts`:**
  - `AppCredential` += **`issuedAt: string`** (ISO) + `mapCredential` popula via `timestampToIso` — aditivo, necessário para ordenar a credencial preferida.
  - **`preferredCredential(app): AppCredential | null`** — credencial `approved` mais recente por `issuedAt` (sort DESC estável; vazios vão pro fim de forma determinística); sem approved, cai na mais recente de qualquer status; `null` se sem credenciais.
  - **`withCredentialSupportProducts(requested, availableProductIds)`** — normaliza (strval + únicos + sem vazios) e anexa `token-service-product`/`oidc-idp-product` **só se existirem** na org, sem duplicar.
  - **`createCredentialForUserApp(user, app)`** — carrega o app (ownership via path do developer no Apigee → 404 propaga) → herda produtos da preferida (**422** se o app não tem produtos a herdar) → revalida DRR-011 contra o self-service atual **filtrando** os que saíram (**409** se sobrar vazio; admin/bypass mantém todos) → anexa support products + **TTL 90d** (`DEFAULT_CREDENTIAL_TTL_MS=7_776_000_000`) → gera a credencial → **recarrega e devolve o app inteiro** (`getAppForUser`), corrigindo a divergência de shape (revoke/delete devolviam só a credencial/204).
- **`src/lib/productsService.ts` — `loadAllProductIds()` (NOVO):** todos os product ids da org (sem filtro self-service; graceful degradation → `[]`). Compartilha o cache de `listApiProducts` com `loadSelfServiceProductIds` — sem custo extra de rede. Usado pelos support products.
- **`src/app/api/portal/apps/[app]/credentials/route.ts` — export `POST` (NOVO):** auth 401 → `isValidAppPath` 400 → `checkBodySize` 413 → `createCredentialForUserApp` → **201** com o app inteiro; `AppsServiceError`→status (422/409); upstream 404→404 senão 502. CSRF via `proxy.ts` (Origin===Host). Novo `route.test.ts` (8 testes). O body não é lido (produtos são herdados, não vêm do cliente — fiel à spec).

**Review adversarial (Explore) — 0 bug real.** 12 achados, todos falsos positivos ou decisões intencionais: (#1 "sort muta input" — `filter()` devolve array novo, sem mutação; #5 "generate não valida retorno" — o retorno é **descartado**, o reload é a fonte de verdade; #3 "filtrar requested contra available" — **rejeitado**, pioraria o caso de `loadAllProductIds` degradar p/ `[]` → apagaria todos os produtos; #6 filtro parcial DRR-011 vs createApp — **intencional/fiel à spec**: produtos são herdados, não escolhidos pelo usuário; #11 idempotência — createCredential é não-idempotente **por design**). Reforçados 2 testes que travam os comportamentos questionados (issuedAt vazio determinístico; filtro parcial prossegue). Nenhum vazamento de `consumerSecret` (verificado caso a caso; `mapCredential` não serializa o secret).

**Decisões:** (a) endpoint Apigee `keys/create` com `keyExpiresIn` (TTL 90d) — a **forma exata do contrato externo deve ser confirmada contra o Apigee HML antes da escrita real** (gated por confirmação do owner). (b) Resposta = app inteiro recarregado (paridade de shape). (c) `withCredentialSupportProducts` mantém responsabilidade única (anexar support products que existem) — não filtra os herdados (tradeoff seguro sob graceful degradation).

**Bloqueios:** a **escrita real no Apigee HML** segue **não confirmada** — o código está pronto e testado (mock), mas runtime/deploy exige liberação + confirmação do owner. **Restante da Fase 4** (4 itens MED/LOW): `CRED-MAP-SHAPE` (expiresAt→número), `CRED-HAS-CHECK`, `APPS-CREATE-MACHINENAME-DERIVE`, `APPS-OWNERSHIP-GUARD`, `APPS-RESPONSE-XSRF-NOSTORE`. Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-24 (tarde/4) — ✅ FASE 3 FECHADA — MED #18 (payload decode) + #20 (session shape)

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 94 files / 894 pass / 17 skip   (+1 file, +20 testes vs tarde/3)
build       ✅ standalone OK
```

**Escopo:** os 2 itens MED restantes da Fase 3 do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`. Backend-only; todo código novo é **Node/Next.js puro, sem citar PHP/Drupal/React** (regra `code-node-nextjs-only`; o módulo Drupal foi lido só como especificação do contrato).

- **`#18 AUTH-PAYLOAD-DECODE` — `src/lib/auth/payloadDecode.ts` (NOVO) + `.test.ts` (18 testes, `// @vitest-environment node`):**
  - `decodePayload(request)` — aceita **`application/x-www-form-urlencoded`/`multipart/form-data`** (precedência por content-type, via `request.formData()`) **ou `application/json`** (corpo cru). Tolerante: corpo ausente/em-branco/JSON-inválido/array-no-topo/escalar → `{}`. Entradas `File` de formulário são ignoradas (auth não carrega arquivos).
  - `normalizePayload(value)` — percorre recursivamente objetos/arrays e **desembrulha qualquer valor string que seja JSON de objeto/array** (após `trim`, começa com `{`/`[` e parseia); strings comuns são **preservadas sem trim** (o trim serve só para detecção). Fiel ao contrato de decode do portal.
  - Plugado em **`src/app/api/auth/password-reset/route.ts:51`** (substitui o decode ad-hoc `request.json()`+cast) e **`src/app/api/auth/register/route.ts:45`** (agora aceita form-or-JSON; **removido o branch `400 "Body inválido"`** — corpo inválido vira `{}` → reprovado pelo schema com 400 + erros de campo). Sem regressão (23 testes das 2 rotas verdes).
- **`#20 AUTH-SESSION-SHAPE` — `buildSessionPayload` alinhado ao contrato:**
  - **`src/lib/auth/sessionPayload.ts`** — `SessionUser.uid` agora **`number`** (era `string`); `username`/`firstName`/`lastName` **reais** quando disponíveis. Fallback: `username` derivado do email (`usernameFromEmail`), `uid` = `Number(user.id)` se finito senão **0** (só no modo dev/test por header — em prod o uid real está sempre presente). `displayName` segue o `username` (paridade com o nome de exibição do portal).
  - Dados reais fluem pela cadeia: **`src/lib/userStoreTypes.ts`** `User` += `uid?: number` + `username?: string` (opcionais → fakes de teste não quebram) → **`src/lib/usersStore.ts:48`** `rowToUser` popula `uid: Number(uidStr)` + `username: row.name` (coluna `name`) → **`src/lib/auth.ts`** `CurrentUser` += `uid?/username?/firstName?/lastName?` + `getCurrentUser` no caminho de produção repassa esses campos do **`liveUser` já carregado na revalidação de status** (sem query extra; o modo dev/test segue retornando só `{id,email,roles}`).
  - Testes atualizados/estendidos: `usersStore.test.ts` (+1: uid 42 / username `alice.silva`), `auth.test.ts` (fixture `liveUser` enriquecido + expectativa do caminho prod), `sessionPayload.test.ts` (uid de fallback 0 + novo teste de shape real), `react-auth/session/route.test.ts` (fixture `uid` → número).

**Review adversarial (Explore) — 0 bug real.** Confirmado caso a caso: nenhum dos 17 route handlers que chamam `getCurrentUser` (products/catalog/slug/spec/sandbox/workspace/profile/apps/credentials/revoke/adminGuard/serverSession) serializa o objeto `CurrentUser` inteiro numa resposta — todos extraem `id`/`email`/`roles` e passam a services que devolvem DTOs próprios → os novos campos **não vazam**. Sem prototype-pollution explorável no `decodePayload` (consumidores usam Zod `.strict()` ou leitura de campo nomeado; atacante já controla o corpo). Sem double-read (form e JSON em ramos `if/else` exclusivos; `formData()` com `.catch`). 1 achado **LOW** (chaves de formulário repetidas mantêm só a última) — **irrelevante** para payloads de auth (campos de valor único); não corrigido.

**Decisão (paridade de login):** `#15`/`#17` (status HTTP ricos 403/422/429 no login) seguem **descartados** — exigiriam o route handler dedicado de login (Opção B), removido por decisão do owner. O efeito de proteção (flood) já vive no `authorize`.

**Bloqueios:** nenhum novo. **Fase 3 (Segurança de auth) = COMPLETA** (7 HIGH + login-flood + MED #14/#16/#18/#19/#20). **Próximo livre:** **Fase 4 — `createCredential`** (gap nº1, `CRED-CREATE`/`FLOW-CREDENTIAL-CREATE`) — implementável em TDD com Apigee mockado, mas a **escrita real no Apigee HML** precisa ser confirmada com o owner antes de qualquer mutação. Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-24 (tarde/3) — ✅ FASE 3 MED — login-flood (#2/#3/#4) via flood no `authorize`

**Gates VERDES:** typecheck 0 · lint 0 · test **93 files / 874 pass / 17 skip** · build OK.

**Fato técnico que corrige a premissa antiga ("login-flood bloqueado-por-design"):** o `authorize` do NextAuth v5 (beta.31) **recebe o `request`** como 2º parâmetro (`authorize(credentials, request: Request)` — confirmado em `@auth/core/providers/credentials.d.ts`: *"you have access to the original request as well"*). Logo, dá para ler o IP e aplicar flood **no caminho de login real** (signin page → `signIn('credentials')` → `authorize`), sem route handler dedicado. O que o `authorize` **não** faz é surfaçar status HTTP ricos (só `User | null`); o 429-HTTP-limpo seria um endpoint à parte (descartado nesta decisão).

- **`src/lib/auth/loginFlood.ts` (NOVO) + `.test.ts`** — mecânica de flood de login sobre o `rateLimiter`: por **IP** (`login_ip`, 50/1h) e por **conta** (`login_user`, 5/6h, chave = `loginAccountKey` = identifier trim+lowercase). Conta **falhas**; `clearLoginAccountFlood` no sucesso (limpa só a conta, **não** o IP). `isLoginFloodBlocked` avalia IP antes da conta. Limiter/`now` injetáveis.
- **`src/lib/auth/credentialsAuthorize.ts` (NOVO) + `.test.ts`** — orquestração testável: extrai identifier (alias `email`) + senha → flood-check (bloqueio **antes** de gastar argon2) → `validateCredentials` → sucesso: `clear` + user; falha: registra flood **só** em `INVALID_CREDENTIALS`. **`src/auth.ts`** `authorize` agora delega a esta função, passando `request`.
- **Decisão (flood IP #4 / flood conta #2 / clear-on-success #3):** o flood protege o login **real**; o bloqueio aparece como falha genérica do NextAuth (não 429 HTTP). Trade-off aceito pelo owner (foco: efeito de proteção contra brute-force, não o status cosmético).
- **Review adversarial (Explore):** 1 bug real corrigido — o catch genérico registrava flood para **qualquer** erro (ZodError de payload malformado, falha transitória de DB) → podia travar contas legítimas durante instabilidade de infra; agora **só `INVALID_CREDENTIALS`** conta (+2 testes). Enumeração (retorno rápido sob flood), bypass por caixa/whitespace e IP-spoof (proxy localhost-only confiável) = **falsos positivos** verificados.

**Conflito de sessão paralela resolvido:** uma **outra sessão** (Claude desktop) criou em paralelo `src/app/api/react-auth/login/route.ts` (+test) — a **Opção B** (route handler dedicado com 429/403/422/426 + `signIn`, eventos `login_failed_ip`/`login_failed_user`). As duas coexistindo causavam **dupla validação de senha** (rota B → `signIn` → `authorize` → flood A) + dois sistemas de flood. Por decisão do owner (manter o flood no `authorize`), a rota B foi **removida do app** (backup recuperável em `scratchpad/removed-route-B-react-auth-login/`). Owner vai encerrar a sessão paralela para evitar novas colisões no mesmo working tree.

**Pendente Fase 3 MED/LOW:** `AUTH-PAYLOAD-DECODE` (#18, form-or-JSON + normalize), `AUTH-SESSION-SHAPE` (#20, uid numérico + username real). `AUTH-LOGIN-INVALID-CREDENTIALS`/`VALIDATE-EMPTY` (#15/#17, status HTTP ricos) só com endpoint dedicado — **descartado** nesta decisão. Depois Fase 4 `createCredential`. Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-24 (tarde/2) — 🟡 FASE 3 MED — rate-limit service + flood do password-reset

**Gates VERDES:** typecheck 0 · lint 0 · test **91 files / 858 pass / 17 skip** (+10) · build OK.

- **`src/lib/rateLimit.ts` (NOVO) + `.test.ts`** — serviço de flood/rate-limit **sliding-window in-memory** (VM HML single-process; multi-instância exigiria store compartilhado). Interface do plano: `isAllowed(event, limit, windowMs, identifier?, now?)` / `register(...)` / `clear(...)`; `now` injetável; singleton `rateLimiter`.
- **`src/lib/clientIp.ts` (NOVO)** — `getClientIp(request)` via `X-Forwarded-For` (1º hop) → `X-Real-IP` → `'unknown'`.
- **`AUTH-PASSWORD-RESET-FLOOD-IP` (#6) + `AUTH-PASSWORD-RESET-FLOOD-ACCOUNT` (#5)** — plugados no `password-reset/route.ts`: flood por **IP** (50/1h) checado+registrado em toda solicitação não-vazia → **429**; flood por **conta** (5/6h) só p/ conta ativa. **Decisão de segurança (desvio deliberado do "429" do contrato):** quando o flood por conta excede, NÃO retorna 429 (revelaria existência — só conta ativa chega lá); **registra e devolve o 200 genérico sem enviar** o email. Protege a caixa do alvo sem abrir oráculo de enumeração. O 429 por IP é seguro (independe da conta).

**MED já cobertos antes (efeito dos HIGH):** `AUTH-XSRF-HEADER-SUBSCRIBER` (#7, `applyXsrfHeaderAlias`), `AUTH-LOGIN-RESOLVE-ACCOUNT` (#16, `identifier`), `AUTH-SESSION-PARTNER-PAYLOAD` (#19, `buildSessionPayload`).

**Pendente Fase 3 MED:** **login flood** (`AUTH-LOGIN-FLOOD-IP/ACCOUNT/CLEAR` #2/#3/#4) está **bloqueado-por-design**: o NextAuth `authorize` não recebe Request/IP nem o resultado (sucesso/falha), então flood-de-login-por-IP + clear-on-success exigem um **route handler de login dedicado** (que também surfaçaria os status HTTP ricos 403/422/429 — itens #15/#17). Também pendentes: `AUTH-PAYLOAD-DECODE` (#18, form-or-JSON+normalize), `AUTH-SESSION-SHAPE` (#20, uid numérico + username real), `AUTH-LOGOUT` via NextAuth catch-all. Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-24 (tarde) — ✅ FASE 3 (Segurança de auth) — 7 itens HIGH COMPLETOS

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 90 files / 848 pass / 17 skip  (+37 vs FASE 2; +4 files)
build       ✅ standalone OK (+rotas /api/react-auth/session e /logout)
```

**Escopo entregue:** os **7 itens HIGH** da Fase 3 (segurança de auth transversal) do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`. Backend-only (frontend fora de escopo); todo código novo é **Node/Next.js puro, sem citar PHP/Drupal/React** (regra `code-node-nextjs-only`).

- **`AUTH-ERROR-RESPONSE-SHAPE` + `AUTH-XSRF-COOKIE` (fundação)** — `src/lib/auth/portalResponse.ts` (NOVO) + `.test.ts`: `errorResponse(message, errors, status, {requestId,request})` → corpo `{message, errors}` com `filterFieldErrors` (descarta strings vazias, junta arrays); `authJsonResponse` builder canônico (cache `no-store, no-cache, must-revalidate` + `x-request-id` + **cookie XSRF reemitido**, reusando `generateXsrfToken`/`xsrfCookie` de `responseHeaders.ts`); `isSecureRequest` (prefere `x-forwarded-proto`, fallback protocolo da URL). O cookie XSRF é anexado no builder compartilhado → satisfaz ambos os itens.
- **`AUTH-SESSION-GET`** — `src/app/api/react-auth/session/route.ts` (NOVO, GET público, sempre 200) + `src/lib/auth/sessionPayload.ts` (`buildSessionPayload`, NOVO) + testes. Sem sessão → `{authenticated:false,user:null}`; autenticado → `{authenticated:true,user:{uid,email,username,displayName,firstName,lastName,roles,partnerAccess}}`. Builder **enxuto** (reusa `partnerAccess` + `loadSelfServiceProductIds` fail-soft; **sem** a chamada Apigee de `appCount` do profile). username derivado do email; firstName/lastName/uid-numérico/username-real = follow-up MED (#19/#20).
- **`AUTH-LOGOUT`** — `src/app/api/react-auth/logout/route.ts` (NOVO, POST) + testes. Guard CSRF same-origin próprio (rotas de auth ficam fora do CSRF do proxy); `signOut({redirect:false})` fail-soft **e** expira o cookie de sessão NextAuth (`authjs.session-token` + `__Secure-` com Secure em HTTPS) na própria resposta (garantia determinística); 200 `{authenticated:false,user:null}`.
- **CSRF same-origin extraído** — `src/lib/sameOrigin.ts` (NOVO): `isSameOrigin`/`isCrossSite` (host+porta, constant-time, Origin→Referer→bloqueia) movidos do `proxy.ts` (privados) → compartilhados com o logout. **`proxy.ts` refatorado** para importar; `proxy.test.ts` 17/17 verde (sem regressão).
- **`AUTH-LOGIN` + `AUTH-LOGIN-BLOCKED-ACCOUNT`** — `usersStore.findByUsername` (NOVO; coluna `name`, `LOWER()`, default_langcode=1) + interface `UserStore`; `userService.resolveAccountForLogin(identifier, store)` (email→username, guard de vazio); `validateCredentials` agora aceita `identifier` (email **ou** username) e **reordena o gate de status (blocked/pending) para ANTES da verificação de senha** (só contas ativas chegam à senha — paridade). `loginInputSchema` usa `identifier` (trim, sem lowercase forçado). `src/auth.ts` `authorize` lê `identifier ?? email` (compat com a tela de login atual). Fakes de `UserStore` nos testes (userService/registerService/adminApproval) ganham `findByUsername`.
- **`AUTH-PASSWORD-RESET`** — `src/app/api/auth/password-reset/route.ts` reescrito: aceita `identifier` (email **ou** username, alias `email`), resolve via `resolveAccountForLogin`, **gate de conta ativa** (só active recebe email), defesa anti-enumeração mantida (sempre 200 + mensagem **genérica invariante**), `422` com error shape quando vazio, cookie XSRF. Body inválido → tratado como vazio → 422.

**Review adversarial (Explore):** 4 achados → **2 aplicados**, 2 descartados. Aplicados: (HIGH) reflexão do `identifier` na mensagem do password-reset removida → mensagem genérica invariante (mais segura + enumeração estritamente melhor); (MED) guard de identifier vazio em `resolveAccountForLogin`. Descartados: (FALSO POSITIVO) "Set-Cookie do XSRF sobrescrito no logout" — teste prova empiricamente que `getSetCookie()` retorna XSRF **e** os cookies de sessão expirados (Set-Cookie nunca é dobrado por vírgula); (NÃO-BUG) campos `identifier`+`email` no `authorize` = alias de compat deliberado e documentado.

**Decisão honesta (paridade de login):** o login do app usa o NextAuth (`authorize`), que devolve null em falha — os **status HTTP ricos** (403 blocked / 422 invalid / 429 flood) do contrato não são surfaçados por essa via. As melhorias de **validação** (username + gate-antes-da-senha) são paridade-corretas e ficam no core compartilhado; um route handler de login dedicado com os shapes HTTP exatos seria um item à parte (não nos 7 HIGH). Rate-limit/flood (429) = itens MED da Fase 3, ainda pendentes.

**Bloqueios:** nenhum novo. **Próximo livre:** Fase 3 **MED/LOW** restantes (13 itens — flood/rate-limit de login e reset por IP/conta, normalização de payload, partnerAccess no payload de sessão, uid numérico/username real no shape de sessão, logout via NextAuth catch-all). Depois Fase 4 `createCredential` (verificar write-side Apigee). Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-24 — ✅ FASE 2 (Sandbox) restante (21 MED/LOW) CONCLUÍDA + REGRA "só Node/Next.js"

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 86 files / 811 pass / 17 skip  (+44 vs 2026-06-23 noite/8)
build       ✅ standalone OK
```

**Escopo entregue:** os **21 itens MED/LOW** restantes da Fase 2 (Sandbox/try-it) do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`. Todo o código novo é **Node/Next.js puro, sem citar PHP/Drupal/React** (regra nova — abaixo).

- **Headers (allowlist) — `src/lib/sandbox/headerPolicy.ts` (NOVO) + `.test.ts`:** modelo **allowlist** (`SANDBOX_BASE_ALLOWED_HEADERS` 10 nomes + `operationAllowedHeaderNames(operation, spec)` derivando de params `in:header` e securitySchemes `apiKey` em header via `extractSecuritySchemes`) + **denylist** `SANDBOX_FORBIDDEN_HEADERS` (15). `filterSandboxHeaders(headers, operation, spec)`. **Decisão:** `authorization`/`apikey`/`api-key` voltam a ser **permitidos** (reverte o bloqueio SVC-05 de `authorization`) — o try-it precisa da credencial do dev; `cookie`/`set-cookie` seguem proibidos; destino já limitado a hosts públicos Apigee/DASA. Itens: `SBX-HEADER-ALLOWLIST`/`FORBIDDEN`/`OP-DERIVED`.
- **Destination — `src/lib/sandbox/destination.ts` (NOVO) + `.test.ts`:** `resolveSandboxDestination(spec, serverUrl, path, method, opts)` → `{allowed, reason, environment(s), serverUrl, allowedHosts, apigeeHost, dnsOverride, proxy(ies), backend, products, operation}`; `sandboxDnsOverrideForHost(host, {dnsOverrides, isHmlPortal})` (default HML `api-gateway-01-hml.dasa.com.br→34.160.12.34`, só IP público); `extractSpecProxyNames` (x-apigee-proxy(es)/x-proxy(es)). Enrichment de proxies/environments por produtos Apigee é **injetável** (`opts.products`), **não plugado no hot path**. Itens: `SBX-DESTINATION-RESOLVE`/`DNS-OVERRIDE`.
- **specUtils — `src/lib/sandbox/specUtils.ts` (estendido) + `.test.ts` (NOVO):** `listServerUrls` agora delega a `spec/extract.extractServers` (inferência **Swagger 2.0**); `inferEnvironmentFromServer(url,{isHmlPortal})`; `sanitizeUrlForOutput(url)` (scheme://host[:porta]/path, descarta query/fragment/creds); `buildSandboxQueryString` (RFC 3986). Itens: `SBX-SWAGGER2-INFER`/`ENV-INFER`/`URL-SANITIZE`/`URL-BUILD`.
- **Orquestração — `src/lib/sandbox/sandboxService.ts`:** `SandboxResponse` += `reasonPhrase` + `destination` (url agora **sanitizada**); pipeline = resolve destination → URL (RFC3986) → guard com `allowedHosts` do destination → **DNS pinning** com precedência do `dnsOverride` → fetch com `filterSandboxHeaders` → `prettyPrintJsonBody` (pretty-print quando Content-Type JSON) → 502 com `details.url` sanitizada. Itens: `SBX-RESPONSE-SHAPE`/`RESP-JSON-PRETTY`/`UPSTREAM-FAILURE-502`.
- **proxy.ts (transversal — todas as rotas mutantes `/api/portal/*`):** `Sec-Fetch-Site: cross-site` → 403; `isSameOrigin` compara **host + porta** (default 443/80) com fallback **Referer** quando Origin ausente (mantido o bloqueio estrito quando Origin **e** Referer ausentes). Itens: `SBX-SAMEORIGIN-HOSTPORT`/`CSRF-FETCHSITE-ORIGIN-REFERER`. +6 testes em `proxy.test.ts`.
- **Cache — `src/lib/responseHeaders.ts` + `src/app/api/portal/catalog/[id]/sandbox/route.ts`:** `sandboxHeaders()` (`Cache-Control: no-store, no-cache, must-revalidate`); a rota passa `isHmlPortal` (host contém `-hml.`). Item: `SBX-CACHE-NOSTORE`.
- **Reuso confirmado (sem código novo):** `SBX-DNS-PINNING` (dispatcher undici já existente), `OPENAPI-VIEWER-DATA`/`SPECMETA-EXPOSE` (módulo `spec/`), `XSRF-COOKIE`, `URL-ALLOWED-SCHEME-HOST` (guard já bloqueia localhost/.local/host-sem-ponto).
- **Adiados c/ justificativa:** `FEATURE-ADMIN-NAV-TREE` → Fase 6 (tela de admin); `SBX-PAYLOAD-DECODE` multipart → não necessário (console envia JSON; Zod cobre o core); double-submit XSRF nas telas → Fase 5 (NextAuth).

**Review adversarial (Explore):** 2 achados HIGH = **falsos positivos** verificados — `extractSecuritySchemes` faz herança OpenAPI correta (operação sobrescreve global); `SecuritySchemeMeta.headerName` é sempre `string` (coagido por `str()` em `spec/extract.ts:308`). **Nenhum bug real novo.** Hardenings deliberados pré-existentes (HTTPS-only, DNS pinning sempre-on) confirmados como não-bug.

**REGRA NOVA do owner (CAPS, reforçada 2x): código só Node + Next.js — nunca PHP nem React-SPA legado.** Gravada em `../../CLAUDE.md` (Regras invioláveis) + memória `code-node-nextjs-only`. O módulo Drupal/PHP é **só especificação para leitura**; a implementação não cita PHP/Drupal/`ReactPortalController`/nº de linha PHP/`CURLOPT_*`/`STATE`. **Exceções funcionais** (não são legado a remover): React do framework Next.js; `src/lib/drupal.ts`/store de usuários (ponte de dados do parallel-run). Todo o código novo desta sessão = **0 referências** ao legado (verificado). Alcance decidido p/ o código antigo: **transformar conforme for tocado** (não houve varredura em massa dos ~90 arquivos com refs históricas).

**Bloqueios:** nenhum novo. **Próximo livre:** Fase 3 (segurança auth — CSRF/XSRF/sessão/rate-limit, 20 itens / 7 HIGH) — parte do XSRF/CSRF já adiantada aqui (cookie + alias + Sec-Fetch-Site + Referer). Depois Fase 4 `createCredential` (verificar write-side Apigee). Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-23 (noite/8) — ✅ FASE 2 (Sandbox) itens HIGH — SSRF DNS-resolve + anti-rebinding (DNS pinning) + XSRF cookie/alias

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 83 files / 767 pass / 17 skip  (+29 vs noite/7)
build       ✅ standalone OK (undici import dinâmico não quebra o build)
```
Runtime do DNS pinning **validado offline** (server local 127.0.0.1): `connect.lookup` é invocado, a conexão usa o IP pinado mesmo com hostname `.invalid` não-resolvível, e o `Host`/SNI original é preservado.

**Escopo entregue:** os 6 itens **HIGH** da Fase 2 do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md` (Sandbox/try-it — SSRF + contrato). Fonte de verdade = `dasa_portal_fixes/.../ReactPortalController.php:2445-2573` (mapeado via agente). 4 itens de código + 2 reuso da Fase 1.

- `SBX-QUALITY-GATE` / `SBX-SPECMETA-EXPOSE` → **reuso** (sem código novo): `spec/quality.ts buildQualityGate` (9 checks) e `getCatalogItemDetail`→`spec_meta` (servers/operations/qualityGate) já entregues na noite/7.
- `SBX-SSRF-DNS-RESOLVE` + `SBX-SSRF-HOST-ALLOWLIST` → **`src/lib/sandbox/ssrfGuard.ts` reescrito** (TDD, `ssrfGuard.test.ts` novo / 23 testes): `isPublicIp` (IPv4 ranges priv/reservado + IPv6 via `ipv6ToBytes` 16-byte parser), allowlist com os 4 patterns Drupal (`*.dasa.com.br`/`*.googleapis.com`/`*.apigee.net`/`*.apigee.googleapis.com`) + `allowedHosts` do registry, bloqueio localhost/.local/host-sem-ponto, **resolução DNS A+AAAA+getaddrinfo com anti-rebinding (todos os IPs devem ser públicos)**. Retorna `{allowed, pinnedIps}`. HTTPS-only (hardening sobre o Drupal). Resolver injetável (`opts.lookup`).
- `SBX-SSRF` runtime → **`sandboxService.ts:159+`** consome `{allowed, pinnedIps}` e cria **DNS pinning** via `createPinnedDispatcher` (import dinâmico `undici.Agent` + `connect.lookup` pinado, hostname preservado p/ SNI), com `destroy()` no finally. Guard agora async com `allowedHosts:[serverHost]` (fiel ao `resolveSandboxDestination`).
- `SBX-XSRF-COOKIE` → **`responseHeaders.ts`**: `generateXsrfToken` (256 bits hex, Web Crypto), `xsrfCookie` (Path=/, SameSite=Lax, sem HttpOnly, Secure em HTTPS), `XSRF_COOKIE_NAME`. Anexado em **`sandbox/route.ts`** (Set-Cookie no 200; +`route.test.ts` novo).
- `SBX-XSRF-HEADER-ALIAS` → **`proxy.ts`**: `applyXsrfHeaderAlias` copia `X-XSRF-TOKEN`→`X-CSRF-Token` (sem sobrescrever) nos downstreamHeaders (+3 testes em `proxy.test.ts`).

**Review adversarial (Explore) — 2 HIGH reais corrigidos, falsos positivos descartados com evidência empírica:**
- **HIGH-01** (bypass SSRF→loopback): `new URL` normaliza `[::ffff:127.0.0.1]`→`[::ffff:7f00:1]` (forma hex); a 1ª implementação só casava a forma com pontos → `::ffff:7f00:1` (=127.0.0.1) passava como público. **Meu teste tinha falso-verde.** Fix: `isReservedIpv6` opera sobre os 16 bytes (`ipv6ToBytes`), cobrindo IPv4-mapped/compat/NAT64. Regressão adicionada.
- **HIGH-02** (TOCTOU DNS rebinding): o guard resolvia DNS mas o `fetch` re-resolvia no connect. Fix: DNS pinning (acima) — fecha a janela. Equivalente ao `CURLOPT_RESOLVE` do Drupal.
- **MED**: `192.0.1.0/24` incluído (`192.0.0/23`). **Descartados:** allowlist label-boundary (subdomínios de `dasa.com.br` são da própria DASA, não registráveis por terceiros); formatos octal/decimal/short de IPv4 (`0x7f000001`, `2130706433`, `127.1`) — WHATWG URL **normaliza** p/ `127.0.0.1` → já cobertos (verificado em runtime).

**Decisão honesta (XSRF):** o cookie `XSRF-TOKEN` + o alias estabelecem o **contrato** double-submit, mas a defesa primária de CSRF segue sendo `Origin===Host` (`proxy.ts`); a validação token-based entra com NextAuth (Fase 5), como já previsto na nota do `proxy.ts`. Sem regressão.

**Bloqueios:** nenhum novo. Fase 2 restante (21 itens MED/LOW): headers allowlist/denylist (Node tem 6 forbidden vs 15 Drupal + headers derivados da operação — gap de segurança MED), DNS override (STATE+default HML `api-gateway-01-hml.dasa.com.br→34.160.12.34`), response shape/destination, JSON pretty, URL sanitize, cache no-store.

**Próximo passo:** Fase 2 MED de segurança (headers allowlist/forbidden — mesmo módulo) **ou** Fase 3 (segurança auth, 7 HIGH). Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-23 (noite/7) — ✅ FASE 1 (Catálogo) COMPLETA — módulo `spec` novo (Node/TS, sem React/PHP) + detalhe + admin write

**Gates rodados NESTA sessão e VERDES:**
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 81 files / 738 pass / 17 skip
build       ✅ standalone OK
```
(+143 testes vs. noite/6: 595→738.) **Fase 1 = 26/26 itens.**

**Escopo entregue:** Fase 1 do `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md` (catálogo — completar payload/detalhe + admin save + spec_meta), **toda em Node/Next.js, sem referência a React/PHP/Drupal no código novo** (diretriz do owner; o módulo Drupal é só especificação lida).

**Módulo novo `src/lib/spec/` (TDD strict, 93 testes):** `coerce.ts` (coerção defensiva), `types.ts` (modelo `SpecMeta`), `parse.ts` (parseSpec YAML/JSON + guarda de bytes/aliases + `normalizeSchema` recursivo anti-loop), `extract.ts` (servers c/ inferência Swagger 2.0, operations, schemas, webhooks, governance, security/OAuth, canonicalSource, x-apigee-products), `quality.ts` (`evaluateRestQuality` 14 checks + `buildQualityGate` 9 checks), `specMeta.ts` (`buildSpecMeta`/`parseSpecMeta`).

**Detalhe do catálogo:** `src/lib/catalogService.ts` — `CatalogItemDetail`, `getCatalogItemDetail`, `getCatalogItemSpec`, `resolveAccessibleDoc` (choke point de acesso, só publicados, partner-access), `toCatalogItem` (slim enriquecido: `alias`/`specUrl`/`imageUrl`/`categories` + derivação de summary). Rotas `catalog/[id]/route.ts` e `catalog/slug/[slug]/route.ts` plugadas no detalhe; **nova rota** `catalog/[id]/spec/route.ts` (spec crua p/ `specUrl`).

**Modelo/persistência:** `src/db/api_docs_schema.ts` — colunas `categories_json` + `image_url` (anuláveis). `src/lib/apiDocsStore.ts` — `categories`/`imageUrl` em todo o CRUD (record/writeInput/createSchema/rowToRecord/mergePatch/snapshot/inserts), gate de publicação rico (`buildQualityGate`) em `assertPublishable:197`, parser unificado (`qualityForSpec:121` agora usa `spec/parse`+`extractServers` — removido `sandbox/specUtils` do store), `imageUrl` validado (só `https://`/relativo).

**Admin write (CAT-ADMIN-SAVE):** `POST` em `admin/catalog/route.ts` (create, 201) e `admin/catalog/[id]/route.ts` (update, 200) — `adminGate` + `checkBodySize(…, MAX_SPEC_BODY_BYTES)` + `ApiDocsStoreError→status` + audit. `src/lib/adminService.ts` — `toAdminCatalogItem` enriquecido (`bodyText`/`operationsCount`/`specWarnings`/`qualityGate`/`createdAt`/`changedAt`), `qualityGateForNode`, `catalogCoverage` (ligado ao `getAdminOverview`). `src/lib/httpGuards.ts` — `MAX_SPEC_BODY_BYTES` (~4 MiB) + `checkBodySize(maxBytes)`.

**Validação de spec no save + upload (CAT-ADMIN-SPEC-VALIDATE — último parcial, fechado):** `apiDocsStore.validateSpecInput` valida a spec **já no rascunho** (rejeita 422 se não interpretar / não declarar `openapi|swagger` / não declarar `paths`); novo `src/lib/catalogWriteBody.ts` (`parseCatalogWriteBody`) aceita o POST como **JSON ou `multipart/form-data`** (upload de arquivo de spec + campos coagidos). Testes multipart rodam em `// @vitest-environment node` (File do jsdom colide com o undici).

**Reviews adversariais (2 rodadas):** 1ª (módulo spec, 12 achados) → fix `scopes` OAuth (`toRecord`), filtro `schemes`, comentário honesto da guarda YAML. 2ª (write/modelo) → **H1** body cap 10 KiB→`MAX_SPEC_BODY_BYTES` (barrava specs reais), **H2** parser duplicado unificado (Swagger 2.0 server infer divergia entre gates), **M3** `bodyText` decodifica entidades numéricas, **M4** warning DEV/PRD em HML, **L6** `imageUrl` só `https`/relativo. HIGH-1 (`apiProducts: string[]`) confirmado **não-bug** — o consumidor `[slug]/page.tsx` faz `.join(', ')`; produtos da spec ficam em `apigeeProducts`.

**Decisões:** (a) `apiProducts` do catálogo = campo do registro (`string[]`), spec products em `apigeeProducts` (`{name,access}[]`). (b) Gate de publicação passa a exigir `security`+`schemas` (fiel ao contrato) — **só bloqueia publicação, rascunho pode ficar incompleto**.

**Bloqueios:** migração das colunas `categories_json`/`image_url` no Cloud SQL HML **pendente** (sem mutação externa nesta sessão; tabela `api_docs` ainda não aplicada em HML → 503 tratado). `specUrl`/`imageUrl` ficam `null` até admin popular via os novos POST.

**Próximo passo:** Fase 2 (Sandbox/try-it — SSRF/DNS-resolve, contrato) reusando o módulo `spec/`; ou Fase 3 (segurança auth). Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-23 (noite/6) — ✅ GATES VERDES + projeto MOVIDO p/ fora do iCloud (`~/dev/DASA`)

> **Fonte de verdade do projeto agora é `~/dev/DASA`** (fora do iCloud). `~/Documents/DASA` virou backup congelado (marcador `_MOVIDO-PARA-dev-DASA.txt`). Nas próximas sessões, **abrir o Claude Code em `~/dev/DASA`**.

**Gates finalmente rodaram e estão VERDES** (1ª vez desde as edições SMTP de 06-23 tarde — agora **verificadas**):
```
typecheck   ✅ 0 erros
lint        ✅ 0 erros
test        ✅ 70 files / 595 pass / 17 skip (612)
build       ✅ standalone OK
```

**iCloud resolvido de vez:**
- Os "vários erros" de typecheck eram **100% da pasta-lixo `node_modules.icloud-corrupt`** (503M, resíduo da corrupção do iCloud) que o `tsc` varria — **apagada**. Só **1 erro real**: `src/components/Sidebar.tsx:41` (`pathname` possibly null) → corrigido com guard `pathname !== null`.
- `tsconfig.json` **blindado**: `exclude` += `"**/node_modules.*"` (nunca mais varre pastas que o iCloud espalhar).
- ⚠️ O `npm ci` recriou `node_modules` como pasta real (destruiu o symlink `→ node_modules.nosync`), **re-expondo ao iCloud** → por isso o projeto foi **movido p/ `~/dev/DASA`** (rsync íntegro; só `coverage/` excluído, regenerável). `npm ci` + gates **re-confirmados verdes** no novo local. Memórias do Claude copiadas p/ `~/.claude/projects/-Users-slack-dev-DASA/memory/`.

**Próximo passo:** reabrir em `~/dev/DASA` e iniciar a **Fase 1 — Catálogo** (`parseSpec` expandido em `src/lib/sandbox/specUtils.ts` + `getCatalogItemDetail()` + os 7 itens HIGH), TDD strict. Plano: `../../board/PLANO-FASES-IMPLEMENTACAO-2026-06-23.md`.

---

### Atualizacao incremental - 2026-06-23 (tarde) — SMTP O365 (config + diagnóstico de bloqueio de rede) · node_modules/iCloud · paridade backend reconfirmada

> ⚠️ **Gates NÃO rodados nesta sessão** (motivo abaixo) — as edições deste bloco estão **no disco mas NÃO verificadas**. Estado vivo: `../../_ABRIR-PROJETO-DASA.md` (checkpoint 06-23 tarde) e `../../board/SMTP-BLOQUEIO-REDE-2026-06-23.md`.

**node_modules corrompido pelo iCloud (recuperado no disco; install pendente):**
- O projeto vive em `~/Documents` (iCloud). O `node_modules` regrediu para ~31M e o `vitest` quebrava no boot (`ERR_MODULE_NOT_FOUND` em `@vitest/utils/dist/helpers.js`); `cloudd` a ~89% CPU travava operações de FS em massa do npm. **Mesmo vetor de regressão histórico (iCloud).**
- Mitigação aplicada: `node_modules` real → `node_modules.icloud-corrupt`; criado **symlink `node_modules → node_modules.nosync`** (sufixo `.nosync` faz o iCloud **ignorar** a pasta → sem corrupção/lock futuro). **`npm ci` NÃO foi executado** (pausado pelo usuário).
- **Retomar:** `export PATH="/opt/homebrew/bin:$PATH" && npm ci` (instala em `node_modules.nosync` via symlink, sem travar no iCloud) → `typecheck && lint && test && build`.

**SMTP = Office 365 send-only (config + diagnóstico):**
- Relay confirmado pelo owner (print Thalyson): `mail.dasa.com.br:25`, conta `no-reply`, **send-only, SEM auth, SEM TLS, sem caixa de entrada**. **Supersede a "Decisão cravada" antiga de "SMTP deferred / register cria active":** o relay existe e NÃO depende de credencial.
- **Edições (no disco, não verificadas):**
  - `src/lib/mailer/nodemailer.ts` — quando `tls=false`: `ignoreTLS:true` + `tls:{rejectUnauthorized:false}` + `auth` condicional (sem user/pass → `undefined`) + timeouts (`connectionTimeout/greetingTimeout/socketTimeout`) para fail-fast. `secure` segue `port===465`.
  - `src/lib/mailer/nodemailer.test.ts` — +2 testes (relay send-only :25 sem auth / modo `tls=true` força STARTTLS); o mock de `nodemailer` agora expõe `__createTransportMock`.
  - `.env.example` — bloco SMTP real (`mail.dasa.com.br:25`, `no-reply@dasa.com.br`, sem user/pass, `SMTP_TLS=false`).
  - `src/lib/mailer/index.ts` (factory) já passava `auth: undefined` sem user/pass — sem mudança.
- **Bloqueio de envio (lado DASA, NÃO GCP):** da VM `linux-apigee-portal-drupal-hml-001`, SMTP p/ `mail.dasa.com.br` (→ público `189.39.64.200`) dá **timeout em :25 E :587**. GCP **não** bloqueia (sem egress-deny nos projetos `prj-apigee-diag-hml`/host `prj-dasa-spk-hml-bc20`; `allow-egress 0.0.0.0/0`; SMTP externo :25 = OK). VM sai por **Cloud NAT `AUTO_ONLY`** (rede `vpc-spk-hml`), IPs `173.255.114.232 / 34.60.151.146 / 34.60.60.162` (rotacionam); há HA-VPN p/ hub (`vpn-ha-vpn-spk-hml-to-hub`).
- **SPF prova que envio direto não serve:** SPF de `dasa.com.br` autoriza Proofpoint/Azure/O365/on-prem `189.39.64.x` — **NÃO o IP da VM** (`-all`). MX = Proofpoint (`*.pphosted.com`); `deal.com.br` = O365. ➡️ o envio **tem** que sair por relay autorizado: **(a)** gateway `189.39.64.200` (liberar rede), ou **(b)** connector O365 com o IP da VM allowlistado (O365 reenvia a partir de IPs já no SPF). **Mensagem pronta p/ Redes + diagnóstico completo:** `../../board/SMTP-BLOQUEIO-REDE-2026-06-23.md`.
- Para o portal enviar de fato faltam **2 passos**: (1) rede DASA liberar o relay; (2) **build + deploy** com a config SMTP (a build no ar é de 16/jun e **não tem SMTP**). Site no ar responde HTTP 200 via LB `34.36.132.231`, mas **não envia** por esses 2 motivos.

**Paridade backend Drupal→Node reconfirmada no disco (auditoria via workflow, 17 agentes):**
- 30 rotas Drupal: **1 MATCH · 19 PARTIAL · 8 MISSING.** Não existem hoje no Node: `POST .../apps/[app]/credentials` (**createCredential**); `POST admin/catalog` (create) e `POST admin/catalog/[id]` (update); `GET admin/modules` + `POST admin/modules/[name]/[op]`; `GET admin/platform-sync` + `POST .../discovery` + `POST .../audit/reconcile`.
- Camada não-HTTP quase toda ausente: hooks `user_presave` (normaliza username) e `entity_presave` (quality-gate persistente), criação de developer Apigee no registro, `cron`+`ApigeeDiscoverySyncWorker` (exige systemd timer + fila), 4 tabelas `dasa_platform_*`, flood/rate-limit no auth.
- Write-side bloqueado: `usersStore.create/updatePassword/markEmailVerified` lançam "Phase 6.1" → register devolve **503** em HML (e reset/verify não persistem).
- **Ordem sem bloqueio: E1 → C (createCredential) → D → B.** Detalhe completo: `../../board/AUDITORIA-PARIDADE-CODIGO-2026-06-20.md` + `../../board/FASES-PORTE-DRUPAL-NODE-2026-06-23.md`.

**Próximos passos (ordem):** (1) `npm ci` no `.nosync` → gates → verificar as edições SMTP; (2) rede DASA libera o relay (gateway ou connector O365 + allowlist do IP de saída; idealmente **fixar IP estático de NAT** antes); (3) build + deploy HML com SMTP (com confirmação) → testar `POST /api/auth/password-reset` → e-mail chega; (4) implementar gaps backend começando por **createCredential**.

---

### Atualizacao incremental - 2026-06-19 (noite) — Phase 5 entregue

**Phase 5 — NextAuth v5 + shell autenticado. Gates: typecheck 0 · lint 0 · test 70 files / 585 pass / 17 skip · build ✓. Sem deploy.**

Entregues:
- `src/app/api/auth/[...nextauth]/route.ts` — `import { handlers }; export const { GET, POST } = handlers` (fix: `export { handlers as GET }` quebrava o type do Next 16)
- `src/app/api/auth/register/route.ts` + test (9 testes: 201, 400×4, 409, 413, 503, x-request-id)
- `src/app/api/auth/password-reset/route.ts` + test (7 testes: 200 sempre, enumeration defense, fail-soft mailer, truncateForLog)
- `src/app/signin/page.tsx` — plugado em `signIn('credentials', {redirect:false})`, loading/error state, redirect `/dashboard`
- `src/components/ThemeToggle.tsx` + test — localStorage `dasa-theme`, `data-theme` no `documentElement`
- `src/components/SignOutButton.tsx` — `signOut({ callbackUrl: '/' })`
- `src/components/Sidebar.tsx` + test — nav principal + admin condicional + active class via `usePathname`
- `src/components/HomeGate.tsx` + test — async Server Component; saudação pós-login; retorna null se não autenticado
- `src/app/layout.tsx` — async Server Component auth-aware: shell autenticado (sidebar+header+ThemeToggle+SignOutButton) vs shell público
- `src/app/globals.css` — ~100 linhas CSS: `.site-shell--auth`, `.shell-body`, `.site-sidebar`, `.header-user`, `.home-gate-banner`, mobile

Review adversarial (2 HIGH + 6 MED): **PHASE5-01** timing oracle dummy argon2 hash (`userService.ts:173`, diff ~42ms); **PHASE5-02** JWT não invalida `status=blocked` após login (sem check em `session callback` ou `getCurrentUser`). MED: `signIn()` void no signin page; DB offline silenciado no password-reset; 2 testes ausentes (500 genérico no register, issueToken falha). Fixes HIGH pendentes para próxima sessão.

Bloqueios externos (owner): AUTH_SECRET na VM, Cloud SQL Proxy IAM bindings, SMTP DASA (Q-ARCH-02).
`HomeGate` criado+testado mas não integrado em `page.tsx`.

---

## ⚠️ ESTADO REAL pós-regressão (UI sendo RECONSTRUÍDA) — leia `../../_ABRIR-PROJETO-DASA.md`

> As seções "Wave 12 batches 2-3" / "Wave 14" abaixo descrevem o **build deployado em 16/jun que foi PERDIDO** por conflito de sync (iCloud). O tree local regrediu: o **backend foi recuperado** (via coverage HTML), mas as ~18 páginas de UI **não estavam no coverage** e estão sendo **reconstruídas do zero, página a página**. Não trate as Waves históricas como o estado atual do `src/app/`.

### ✅ Re-entrega UI — batch 3 (2026-06-19)
Reconstruídas em Next App Router (TDD strict + review adversarial), gates verdes, **sem deploy** (HML/Apigee intocados):
- **`/[slug]`** — catalog detail (`bffJson('/api/portal/catalog/slug/<slug>', {allowUnauthenticated})`; `isValidSlug`→`notFound`; 404→`notFound`; 401→CTA login; `generateMetadata`; sandbox CTA desabilitado — precedente SANDBOX-404). **Destrava o CTA "Ver detalhes" do `/apis`** (agora `<Link href={/${slug}}>`).
- **`/dashboard`** — `bffJson('/api/portal/workspace')`; contagens (APPCOUNT-0: renderiza 0), latestApp, partner-access tri-state (PARTNER-ACCESS-UNDEFINED).
- **`/products`** — `bffJson('/api/portal/products')`; banner bypass só com `accessPolicy.enabled===false` (ACCESS-POLICY-UNDEFINED); badge de acesso com `aria-label` único por `id` (ARIA-AMBIGUITY).
- **`/apps`** — `bffJson('/api/portal/apps')`; 404→estado developer-not-registered (precedência); link `name||id` + `encodeURIComponent`; sem id→sem link (APPS-LINK-FALLBACK).
- **`/apps/[app]`** — `isValidAppPath`→`notFound`; credenciais; revogada sse `status.toLowerCase()==='revoked'` (CRED-STATUS-CASE); mutações são shells desabilitados.
- **Review adversarial (3 fixes reais aplicados):** href do detalhe do app sem `encodeURIComponent` (`/apps` + `/dashboard`) e `key` de credencial colidindo quando `consumerKey===''` (fallback por índice). 2 falsos positivos descartados (aria-label de product.id; teste de encoding de slug).
- **Gates 2026-06-19:** typecheck 0 · lint 0 · **test 57 files / 498 pass / 17 skip** (+5 files, +50 testes vs batch 2) · **build ✓** (`/[slug]` `/dashboard` `/products` `/apps` `/apps/[app]` ƒ dinâmicas).
- **Próximo (batch 4):** `/admin` + `/admin/*` (RequireAccess) + `/profile` + conteúdo estático (`/faq` `/blog` `/contact`). `src/components/` ainda vazio (shell autenticado depende de Phase 5).

---

## Stack canônico

| Camada | Versão | Notas |
|---|---|---|
| Next.js | 16.2.9 | Breaking changes vs 15 — ler `node_modules/next/dist/docs/01-app/` antes de código |
| React | 19.2.4 | Strict mode roda effects 2× — hooks com side effect precisam cleanup |
| TypeScript | 5 (`strict: true`, `target: ES2022`) | sem `any` implícito |
| NextAuth.js | **v5.0.0-beta.31** | ⚠️ beta há 31 versões — risco documentado em `10-open-questions.md` (Q-FE-AUTH-01) |
| Zod | 4 | validação contratos BFF |
| Vitest | 4 + jsdom + @testing-library/react | sanity test em `src/app/page.test.tsx` NÃO testa RSC |
| ESLint | 9 (flat, `eslint-config-next`) | |
| Deploy alvo | **VM HML existente** (`linux-apigee-portal-drupal-hml-001`) | `output: "standalone"` rsync → /opt/devportal-next + systemd unit + Nginx reverse proxy 127.0.0.1:3000. **NÃO Cloud Run, NÃO Docker** — cravado pelo owner 2026-06-16. |

---

## Phases (alto nível)

| Phase | Status | Progresso |
|---|---|---|
| **0** Sub-decisões arquiteturais | ✅ fechado 2026-06-15 | Mono + NextAuth v5 + Drupal JSON:API + path `frontend/devportal-next/` |
| **1** Scaffold | ✅ entregue 2026-06-15 | Vitest + ESLint + TS + standalone + .nvmrc |
| **2** Portar 32 endpoints PHP → Node BFF | 🟡 **20/25 (80%) — escopo revisado V2 2026-06-16** | 20/25 entregues; W11 (5 auth) pending; AD3/5/6/7/10/11/12 (7 Drupal-only) **removidos do escopo** (out-of-scope, ver Q-FE-AUTH-01 V2) |
| **3** Portar 38 rotas React → App Router | pending | dynamic imports COM `.catch()` obrigatório; remover `devportal-react/` em etapas |
| **4** Conteúdo estático faq/article/landing/page | pending | CMS final TBD (Q-FE-CONTENT-01); apidoc nodes precisam morar fora de Drupal |
| **5** Auth/sessão/CSRF/SMTP | **DECIDIDA Q-FE-AUTH-01 V2** | NextAuth v5 + Credentials + **own users DB** (Drupal-style em Node, sem SSO/OIDC, sem bridge Drupal) |
| **6** Deploy VM HML (não Cloud Run) + cutover | pending | Decisão 2026-06-15: VM existente do Drupal — Drupal removido em etapas |

### Wave 14 — Deploy HML EXECUTADO (2026-06-16)

**Status:** 🟢 devportal-next ATIVO em `https://portal-desenvolvedor-01-hml.dasa.com.br` substituindo Drupal+React legacy.

#### Sequência de execução (sessão deploy)

1. **VM inspect via IAP** (do_silva.ext autorizado): `/opt/` tinha apigee + ops-agent. Falta Node/appuser/cloud-sql-proxy.
2. **setup-vm.sh executado** — appuser criado, libatomic1 + Node 26.3.0 instalados, Cloud SQL Auth Proxy v2.13.0 instalado, systemd units + Nginx vhost instalados.
3. **Descoberto:** Nginx + Cloud SQL Proxy + PHP-FPM rodando via **supervisord** (não systemd). Cloud SQL Proxy já ativo 27d uptime em :3306. Não foi necessário ativar a unit própria.
4. **env-template.sh executado** — `/etc/devportal-next/env` populado com AUTH_SECRET random + DATABASE_URL placeholder.
5. **Drupal credentials descobertos** via `settings.php`: `database=devportal user=portaldb_user pass=<REDACTED>`. Env atualizado.
6. **Tables Drupal confirmadas** via mysql query: `users`, `users_data`, `users_field_data` (18 users), `user__roles`. DESC mostrou `first_name`/`last_name` como custom columns (DASA Drupal install).
7. **Drizzle schema ajustado:** `bigint` → `int` (real schema MySQL), adicionado `firstName`/`lastName` columns custom DASA. `drupalUserStore.rowToUser` atualizado.
8. **Tarball gzip approach** (depois de scp -r recursive de 44MB tomar 11+ min via IAP 30KB/s): tarball 11MB → upload single file → tar xzf → atomic swap.
9. **Layout issues resolvidos** após tentativas: tarball criado a partir de `/tmp/devportal-staged/` com layout final (server.js, .next/server, .next/static, .next/BUILD_ID, node_modules, package.json, public).
10. **systemctl reset-failed** + start — service active running PID 1981941, 64MB RAM.
11. **Nginx reload via supervisord** (`supervisorctl restart nginx`) — pickup do vhost devportal-next.conf.
12. **Smoke público OK:** `https://portal-desenvolvedor-01-hml.dasa.com.br/api/health` → HTTP/2 200 + todos security headers.

#### Estado infraestrutura HML pós-deploy

| Componente | Antes | Agora |
|---|---|---|
| Nginx :443 vhost ativo | drupal-nginx.conf | **devportal-next.conf** (precedência alfabética) |
| `/` HTTP rendering | Drupal+React legacy (com SSO/OIDC/SAML text visível) | **devportal-next** (Next.js, sem SSO) |
| Backend API | Drupal PHP-FPM `/api/react-portal/*` | **Node BFF `/api/portal/*`** |
| /api/auth/* | Drupal | **NextAuth v5 catch-all** |
| Cloud SQL DB | `devportal` (MySQL 8.0.41) | **MESMA** (reusada) |
| Cloud SQL Proxy local | supervisord :3306 | **MESMO** (não tocado) |
| PHP-FPM Drupal | ativo + tráfego | **ativo + idle** (sem tráfego Nginx) |
| `drupal-nginx.conf` | sites-enabled | ainda lá mas sem efeito |

#### ⚠️ CSS QUEBRADO em prod — FIX PENDENTE

Visualmente o site renderiza HTML mas **sem estilos DASA** porque:
- `src/app/globals.css` em algum momento (Wave 13 multiple edits) voltou ao **Next.js boilerplate inicial** (44 linhas, só --background/--foreground)
- Build final NÃO incluiu os tokens DASA portados de `devportal-react/src/styles/tokens.css`
- Build dist `_next/static/chunks/*.css` tem apenas 2.2KB (sem .site-shell, .button.primary, .catalog-grid, etc)

**Como fixar no próximo chat:**

1. Re-escrever `src/app/globals.css` com tokens DASA completos (versão correta documentada em AGENTS.md Wave 12 batch 1 section)
2. `npm run build`
3. Re-tarball + redeploy via comando rápido (ver README "Atalho rápido")

#### Cleanup pendente (Phase 6.2)

- `sudo supervisorctl stop php-fpm` — desliga Drupal PHP-FPM ocioso
- `sudo rm /etc/nginx/sites-enabled/drupal-nginx.conf` — remove vhost órfão
- `sudo supervisorctl restart nginx`
- Archive `/var/www/portal-desenvolvedor-01-hml/` (Drupal codebase) — opcional, mantém como rollback safety

#### Gates finais Wave 14

```
typecheck   ✅
lint        ✅
test        ✅ 561 tests (passwordHash 14 tests + drupalUserStore 11 + LegacyHashError + 535 outros)
build       ✅ standalone bundle 43M + 776K static
deploy HML  ✅ ATIVO https://portal-desenvolvedor-01-hml.dasa.com.br
CSS visual  ❌ globals.css resetado — fix pending
```

### Wave 13 — Big review final + ALL phases fixes (fechada 2026-06-16)

**Entregue:** Phase 6 deploy runbook + Wave 11.1 NextAuth/Drupal MySQL + Phase 4 MDX + big adversarial review final com 11 fixes (HIGH+MED) aplicados.

#### Phase 6 deploy runbook (VM HML)

| Arquivo | Status |
|---|---|
| `deploy/systemd/devportal-next.service` | ✅ systemd unit Node 26 standalone + hardening (NoNewPrivileges, ProtectSystem strict, ReadWritePaths limitado); SuccessExitStatus 0 143 |
| `deploy/systemd/cloud-sql-proxy.service` | ✅ Cloud SQL Auth Proxy local → 127.0.0.1:3306 (mysql HML compartilhado) |
| `deploy/nginx/devportal-next.conf` | ✅ Reverse proxy SSL 443 + Cache-Control immutable em /_next/static; client_max_body_size 64k (aligned com BFF 10KB cap) |
| `deploy/scripts/deploy.sh` | ✅ gcloud scp + atomic swap em /opt (mesma filesystem — CRITICAL-05 fix) + smoke check pós-deploy |
| `deploy/scripts/smoke-check.sh` + self-test | ✅ 20+ checks: pages, redirects, auth 401, security headers; self-test em smoke-check.test.sh |
| `deploy/README.md` | ✅ Runbook completo (setup VM one-time + deploy/release + rollback + parallel-run Phase 6.1/6.2 + Q-DEPLOY-VM-* questions) |

#### Wave 11.1 — NextAuth + DrupalUserStore + 5 auth routes

| Arquivo | Status |
|---|---|
| `src/db/index.ts` | ✅ Drizzle MySQL pool (mysql2, 10 conns, lazy init) |
| `src/lib/drupalUserStore.ts` + test | ✅ Drizzle reads do users + users_field_data + user__roles; Phase 6.1 writes throw com clear message; 11 RED tests sobre mapping/coercion; LOWER() SQL para case-insensitive (CRITICAL-06 fix) |
| `src/auth.ts` | ✅ NextAuth v5 Credentials provider + JWT strategy + augmented Session type; fail-loud sem DATABASE_URL (CRITICAL-01 fix); runtime token validation (HIGH-02 fix); trustHost docs (CRITICAL-03 fix) |
| `src/app/api/auth/[...nextauth]/route.ts` | ✅ Catch-all NextAuth (signin/signout/callback/csrf/session) |
| `src/app/api/auth/register/route.ts` + test | ✅ POST register com confirmPassword + redefined schema preservando preprocess (CRITICAL-02 fix) + 503 graceful em Phase 6.1 (CRITICAL-04 fix); 8 RED tests |
| `src/app/api/auth/password-reset/route.ts` + test | ✅ POST com enumeration defense + email PII truncate em audit log (HIGH-03 fix); 5 RED tests |

#### Phase 4 — MDX content foundation

| Arquivo | Status |
|---|---|
| `next.config.ts` | ✅ withMDX + withBundleAnalyzer composed; pageExtensions inclui mdx/md |
| `mdx-components.tsx` | ✅ MDXComponents customizados (Link interno, anchor externo com rel=noopener noreferrer + target=_blank, h2/h3/code/blockquote styled); safe href fallback (MED-06 fix) |
| `content/README.md` | ✅ Documentação MDX content folder + Q-FE-CONTENT-01 reavaliação Sanity/Strapi futuro |
| `src/app/blog/welcome-portal-dasa/page.mdx` | ✅ Primeiro MDX page no Portal — anúncio rebuild |

#### Big review fixes (11 aplicados — HIGH e MED prioritários)

| ID | Sev | Bug | Fix |
|---|---|---|---|
| **CRITICAL-01** | HIGH | pickUserStore() silent fallback in-memory se DATABASE_URL missing em prod | Throw explícito ao invés de silent — fail-loud |
| **CRITICAL-02** | HIGH | confirmSchema.extend() não re-aplica preprocess do email base | Redefinido schema completo com preprocess explícito |
| **CRITICAL-03** | HIGH | trustHost=true sem docs do proxy contract | Docs inline + deploy README clarificando Nginx localhost-only |
| **CRITICAL-04** | HIGH | drupalUserStore.create() throws generic em prod Phase 6.1 → 500 vago | Detect "Phase 6.1 parallel-run" message → 503 com mensagem clara |
| **CRITICAL-05** | HIGH | deploy.sh atomic swap entre filesystems (/tmp → /opt) não atomic | Staging em /opt mesma filesystem; cp + mv intra-fs garante atomic |
| **CRITICAL-06** | HIGH | findByEmail case sensitivity assumida pela collation MySQL | LOWER() SQL function — independente de collation |
| **HIGH-01** | HIGH | systemd Restart=on-failure sem SuccessExitStatus → restart loops possíveis | SuccessExitStatus=0 143 (SIGTERM aceito) |
| **HIGH-02** | MED-HIGH | session callback cast via unknown sem runtime validation | typeof checks + throw se token shape inválido |
| **HIGH-03** | MED-HIGH | password-reset audit log com email plain (PII / LGPD) | truncateForLog(email, 4) → 'a****@dasa.com.br' |
| **MED-04** | MED | Nginx client_max_body_size 1m vs BFF cap 10KB | Aligned para 64k (folgado p/ sandbox 64KB) |
| **MED-05** | MED | confirmSchema sem `.strict()` (extra fields aceitos) | Adicionado `.strict()` |
| **MED-06** | MED | MDX safe href fallback ausente | href ?? '#' quando ausente |

#### Tests TDD strict no big review

- drupalUserStore.test.ts: 11 RED tests sobre rowToUser/unixToDate/edge cases
- register/route.test.ts: 8 RED tests (200/400/413/422/409/x-request-id)
- password-reset/route.test.ts: 5 RED tests (enumeration defense + trim)
- 534 testes totais passando (+~30 desde início de Wave 13)

#### Gates Wave 13 (FINAL)

```
typecheck   ✅ tsc clean
lint        ✅ 0 errors 0 warnings
test        ✅ 67 files / 534 tests
build       ✅ 20+ endpoints + proxy + robots + 14 UI pages + MDX page
deploy      ✅ deploy.sh bash -n syntax OK; self-test smoke-check.sh 8/8 ✓
```

#### Phase status pós-Wave 13

| Phase | Status |
|---|---|
| 0 sub-decisões | ✅ fechada |
| 1 scaffold | ✅ fechada |
| 2 BFF endpoints | ✅ 25/25 entregues (20 portados + 5 auth Wave 11.1) — 7 Drupal-only out of scope V3 |
| 3 UI port | ✅ 17 páginas (>100% critical path) + e2e + a11y + RequireAccess |
| 4 CMS content | 🟡 MDX foundation entregue; migration completa (13 nodes) ainda pending Q-FE-CONTENT-01 final decision |
| 5 auth | ✅ foundation entregue (NextAuth + Drupal MySQL + 5 routes); Wave 11.1.1 plug SMTP real (Q-ARCH-02) |
| 6 deploy runbook | ✅ systemd + Nginx + Cloud SQL Proxy + scripts + README completos |

#### Pendências externas (autorização owner)

| Item | Bloqueia |
|---|---|
| Cloud SQL Proxy authorization + IAM bindings | Phase 6 dev local + Phase 6.1 cutover |
| SMTP DASA credentials (Q-ARCH-02) | Wave 11.1.1 register confirmation email + password reset |
| Q-PHASE5-FIRESTORE-01 | Decisão de uso do Firestore mencionado |
| Q-FE-CONTENT-01 final | Migração 13 Drupal nodes para CMS final |
| Phase 6.1 deploy + parallel-run | Phase 6.2 cutover |

### Phase 3 Wave 12 batch 6 — Playwright e2e + a11y + bundle analyzer (fechada 2026-06-16)

**Entregue:** infraestrutura completa de e2e/a11y/bundle. Tests não rodados (precisam `npx playwright install chromium` + dev server local).

| Arquivo | Status |
|---|---|
| `playwright.config.ts` | ✅ Config Next.js dev server (port 3000) + chromium project + trace/screenshot on failure |
| `e2e/smoke.spec.ts` | ✅ 18 e2e tests (home, signin/signup/forgot-password forms, /apis empty-state, /admin RequireAccess, /faq/blog/contact, redirects /user/login → /signin, security headers) |
| `e2e/a11y.spec.ts` | ✅ 10 axe-core scans (WCAG 2.1 AA) sobre páginas principais |
| `next.config.ts` | ✅ `@next/bundle-analyzer` integrado via `ANALYZE=true npm run build` |
| `package.json` scripts | ✅ `e2e`, `e2e:ui`, `e2e:install`, `analyze` |
| `vitest.config.ts` exclude e2e | ✅ Já estava em exclude — confirmado |

#### Como rodar e2e localmente (setup separado)

```bash
# 1. Instalar browsers Playwright (~200MB chromium download — uma vez)
npm run e2e:install

# 2. Build production (e2e usa npm start, não dev)
npm run build

# 3. Rodar e2e (Playwright sobe dev server automaticamente)
npm run e2e

# Ou UI mode:
npm run e2e:ui

# Bundle analyzer:
npm run analyze
```

#### Coverage Phase 3 batch 6

- 18 smoke e2e tests + 10 a11y scans escritos
- Tests cobrem: rendering, navigation, redirects, security headers, forms a11y
- a11y: WCAG 2.1 AA via axe-core (color-contrast excluído por enquanto, defer Phase 6 polish)
- bundle analyzer: opt-in via env, não polui build padrão

#### Gates Phase 3 batch 6 (final)

```
typecheck   ✅
lint        ✅
test        ✅ 64 files / 512 tests (vitest, e2e excluído)
build       ✅
e2e         ⏳ Precisa `npm run e2e:install` (download chromium) + dev server
```

### Phase 3 Wave 12 batches 4+5+7-foundation (fechada 2026-06-16)

**Entregue:** 6 páginas + RequireAccess + getServerSession foundation.

| Arquivo | Status |
|---|---|
| `src/lib/serverSession.ts` + test | ✅ Server-side session helper (next/headers); Wave 11.1 → `auth()` NextAuth |
| `src/components/RequireAccess.tsx` + test | ✅ Server Component wrapper `adminOnly?` — empty-state quando bloqueado |
| `src/app/admin/page.tsx` + test (named export AdminOverviewContent) | ✅ Admin overview (RequireAccess adminOnly + bffJson); 7 tests |
| `src/app/admin/catalog/page.tsx` + test | ✅ Admin catalog list; 5 tests |
| `src/app/admin/partner-access/page.tsx` + test | ✅ Partner-access matriz tri-state; 7 tests |
| `src/app/faq/page.tsx` + test | ✅ FAQ placeholder 5 perguntas; 4 tests |
| `src/app/blog/page.tsx` + test | ✅ Blog placeholder (Q-FE-CONTENT-01); 4 tests |
| `src/app/contact/page.tsx` + test | ✅ Contato placeholder (Phase 5 SMTP); 4 tests |

#### Pattern async server components testing

Wrapper async + content async = warnings em jsdom. **Adotado:**
- `Page()` default = wrapper `<RequireAccess><Content/></RequireAccess>`
- `Content` named export testado direto via render
- RequireAccess wrapper testado separadamente
- Full UI integration deixada para Playwright e2e (batch 6)

#### Gates Phase 3 batches 4+5+7-foundation (final)

```
typecheck   ✅
lint        ✅ 0 errors 0 warnings
test        ✅ 64 files / 512 tests (+40 desde início batch 4)
build       ✅ 19 endpoints + proxy + robots + 14 UI pages
```

#### Phase 3 progresso final

| Batch | Status | Pages |
|---|---|---|
| 1-3 | ✅ | 11 pages |
| **4** | ✅ | **admin + admin/catalog + admin/partner-access** |
| **5** | ✅ | **FAQ + Blog + Contact** |
| 6 | ⏳ | Playwright e2e + a11y + bundle |
| 7 | 🟡 foundation | RequireAccess+getServerSession; HomeGate Wave 11.1 |

**17 páginas únicas portadas (>100% do critical path).** Skip /design-system (showcase grande) + /states (admin tool interna) — defer Phase 6 polish.

### Phase 3 Wave 12 batch 3 + Wave 12.4 review fixes (fechada 2026-06-16)

**Entregue:** 4 páginas Next App Router + adversarial review + 5 fixes Wave 12.4.

| Arquivo | Status | Tests |
|---|---|---|
| `src/app/dashboard/page.tsx` + test | ✅ Server async → bffJson /api/portal/workspace; counts + latestApp + partnerAccess tri-state | 11 |
| `src/app/products/page.tsx` + test | ✅ Server async → /api/portal/products; accessPolicy banner; badges aria-scoped | 9 |
| `src/app/apps/page.tsx` + test | ✅ Server async → /api/portal/apps; lista + Novo app UI shell + developer-not-registered (404) precedence fix | 9 |
| `src/app/apps/[app]/page.tsx` + test | ✅ Server async + credentials list + UI shells edit/delete/revoke (case-insensitive status) + slug defense-in-depth | 12 |

#### Adversarial review Wave 12.4 fixes (5 applied)

| ID | Sev | Bug | Fix |
|---|---|---|---|
| **CRED-STATUS-CASE** | HIGH | `cred.status !== 'revoked'` case-sensitive; Apigee retorna 'REVOKED' uppercase em alguns paths | `cred.status?.toLowerCase() !== 'revoked'` + 2 RED tests (REVOKED + APPROVED uppercase) |
| **ARIA-AMBIGUITY** | HIGH | Múltiplos products com `aria-label="access"` idêntico viola WCAG 4.1.1 + RTL ambiguity | aria-label escopado por product.id (`access-${id}`) + RED test com 3 products |
| **PARTNER-ACCESS-UNDEFINED** | MED | `enabled ? 'ativa' : 'desativada'` confunde undefined com false (tri-state semantic) | Explicit `=== true` / `=== false` + 'desconhecida' fallback + 3 RED tests |
| **ACCESS-POLICY-UNDEFINED** | MED | Banner só com `enabled === false` — undefined silenciado (semantic gap) | Documentar com RED test + comportamento explícito |
| **APPS-LINK-FALLBACK** | MED | Link "Ver detalhes" hidden quando `app.name` undefined mas `app.id` presente | Fallback `app.name ?? app.id` + 2 RED tests (id-only + ambos undefined) |

LOW deferred (key collision edge cases — testes futuros).

#### Gates Phase 3 Wave 12 batch 3 + 12.4 (final)

```
typecheck   ✅
lint        ✅ 0 errors 0 warnings
test        ✅ 56 files / 472 tests (+40 vs início batch 3)
build       ✅ 23 routes (19 endpoints + 11 UI pages + proxy + robots)
```

#### Phase 3 progresso

| Batch | Status | Páginas |
|---|---|---|
| 1 | ✅ | Home + SignIn + Apis (3) |
| 2 | ✅ | SignUp + ForgotPassword + [slug] + Profile (4) |
| **3** | ✅ | **Dashboard + Products + Apps + Apps detail (4)** |
| 4 | ⏳ | Admin + Admin/* + DesignSystem |
| 5 | ⏳ Phase 4 dep | Blog + FAQ + Contact |
| 6 | ⏳ | e2e + a11y + bundle |
| 7 | ⏳ Phase 5 dep | HomeGate + RequireAccess wrappers |

**11/15 páginas únicas portadas (~73% Phase 3).** Restam admin (batch 4) + Phase 4 content (batch 5) + e2e/wrappers (batches 6-7).

### Phase 3 Wave 12 batch 2 + Wave 12.3 review fixes (fechada 2026-06-16)

**Entregue:** 4 páginas Next App Router + adversarial review + 3 fixes Wave 12.3.

| Arquivo | Status |
|---|---|
| `src/app/signup/page.tsx` + test | ✅ UI form (firstName/lastName/email/password/confirmPassword); 6 tests |
| `src/app/forgot-password/page.tsx` + test | ✅ UI form email + disclaimer enumeration defense; 6 tests |
| `src/app/[slug]/page.tsx` + test | ✅ Catalog detail (async server component, bffJson, generateMetadata, notFound throw); 8 tests |
| `src/app/profile/page.tsx` + test | ✅ Profile (avatar inicial + dl/dt/dd + edge case appCount=0); 9 tests |

#### Adversarial review Wave 12.3 fixes (3 applied)

| ID | Sev | Bug | Fix |
|---|---|---|---|
| SANDBOX-404 | HIGH | `<Link href="/apis/[slug]/sandbox">` apontava p/ rota inexistente — clique = 404 | Mudado p/ `<button disabled>` "Em construção" até Wave 12.4 sandbox UI |
| SLUG-XSS-DEFENSE | HIGH (defense-in-depth) | `<h1>API: {slug}</h1>` rendering raw slug — React escapa mas falta validation | `isValidSlug(slug)` check + `notFound()` antes de qualquer use; 2 RED tests |
| APPCOUNT-0 | MED | Edge case `appCount=0` não testado (falsy bug latente) | 2 RED tests cobrindo appCount=0 + appCount undefined |

#### Gates Phase 3 Wave 12 batch 2 + 12.3 (final)

```
typecheck   ✅
lint        ✅ 0 errors 0 warnings
test        ✅ 52 files / 432 tests (+31 vs início batch 2)
build       ✅ 19 endpoints + proxy + robots + 7 UI pages (/, /[slug], /apis, /forgot-password, /profile, /signin, /signup)
```

#### Phase 3 progresso

| Batch | Status | Páginas |
|---|---|---|
| 1 | ✅ entregue | /, /signin, /apis (Home + SignIn + Catalog list) |
| **2** | ✅ **entregue** | /signup, /forgot-password, /[slug], /profile |
| 3 | ⏳ próximo | /dashboard, /apps, /apps/[app], /products |
| 4 | ⏳ | /admin, /admin/*, /design-system |
| 5 | ⏳ Phase 4 dep | /blog, /faq, /contact |
| 6 | ⏳ | e2e Playwright + a11y audit + bundle size |
| 7 | ⏳ Phase 5 dep | HomeGate + RequireAccess wrappers |

**~7/15 páginas únicas portadas (~47% Phase 3).**

### Phase 3 Wave 12 — UI port batch 1 (iniciada 2026-06-16)

**Entregue:** Foundation Phase 3 + 3 páginas Next App Router com TDD strict.

Owner cravou em 2026-06-16:
> "executa a 2 3 4 6 pois ainda nao estao 100%"
> "nao é para utilizar cloudrun nem docker nada disso e para substituir o drupal que esta na vm"
> "esqueca dev e para sempre utilizar HML"

#### Foundation Phase 3 Wave 12

| Arquivo | Status |
|---|---|
| `src/lib/routePaths.ts` | ✅ Port URL constants + routeAliases (8 redirects p/ URL contract estável) |
| `src/lib/bffClient.ts` + test | ✅ Server-side fetch helper p/ /api/portal/* (cookie+x-request-id propagation, BffApiError, timeout 10s, **event listener cleanup** Wave 12.1 fix) |
| `src/app/layout.tsx` | ✅ Root layout completo (header/footer DASA — não mais placeholder) |
| `src/app/globals.css` | ✅ Design tokens DASA + dark mode + utility classes (port de devportal-react/styles/tokens.css) |
| `src/app/page.tsx` + test | ✅ Home (port de HomePage) — 4 feature cards |
| `src/app/signin/page.tsx` + test | ✅ Sign In form (UI only; Wave 11.1 plug action NextAuth); noValidate Wave 12.1 fix |
| `src/app/apis/page.tsx` + test | ✅ Catalog list (async server component → bffJson /api/portal/catalog; error/empty states) |
| `next.config.ts` | ✅ Wave 12.1 fix: implementa `redirects()` para routeAliases (URLs antigas /user/login → /signin etc.) |

#### Adversarial review Phase 3 Wave 12 — 4 findings, 3 reais aplicados

| ID | Sev | Bug | Fix Wave 12.1 |
|---|---|---|---|
| LEAK | HIGH | bffClient `addEventListener` sem `removeEventListener` → memory leak após N requests | Cleanup explícito em `finally` + 2 RED tests (mesma function reference; cleanup on throw) |
| REDIRECTS | MED | routeAliases declarados mas `next.config.ts` sem `redirects()` → URLs antigas 404 | Implementado redirects() com Object.entries do routeAliases |
| SIGNIN-NOVALIDATE | MED | Form sem noValidate → browser popup bloqueia async action Wave 11.1 | Adicionado `noValidate` |
| DRY | LOW | Inline styles duplicados em signin/page.tsx | Deferred (refactor pós Wave 11.1) |
| TOKENS | falso positivo | Agent leu errado; globals.css TEM todos tokens portados | — |

#### Próximas iterações Phase 3 (batches 2-7)

Pendentes para sessões seguintes (cada batch ~3-5 dias FTE):
- **Batch 2**: /signup + /forgot-password + /:slug (catalog detail) + /profile
- **Batch 3**: /dashboard + /apps + /apps/[app] + /products
- **Batch 4**: /admin + /admin/* + /design-system
- **Batch 5**: /blog + /faq + /contact (placeholders / Phase 4 CMS)
- **Batch 6**: e2e Playwright + accessibility audit + bundle size analysis
- **Batch 7**: HomeGate logic + RequireAccess wrapper (depende Phase 5 NextAuth)

#### Gates Phase 3 Wave 12 + 12.1 (final)

```
typecheck   ✅
lint        ✅ 0 errors 0 warnings
test        ✅ 48 files / 401 tests (+22 desde início Phase 3)
build       ✅ 19 endpoints + proxy + robots + 3 UI pages (/, /signin, /apis)
```

### Wave 11 V3 spike (iniciada + foundation entregue 2026-06-16)

**Estratégia V3 cravada após confirmação owner:** REUSAR Drupal `users_field_data`
MySQL (Cloud SQL HML existente: `apigee-portal-drupal-hml`, MySQL 8.0.41, IP
privado `<REDACTED-IP>`). Detalhes: `_meta/q-fe-auth-01-decision-2026-06-16.md` §V3.

#### Foundation Wave 11 entregue (este passe)

| Arquivo | Status | Notas |
|---|---|---|
| `src/db/schema.ts` | ✅ MySQL mirror | `users`, `users_field_data`, `user__roles` (Drupal 10 schema) |
| `src/lib/passwordHash.ts` + test | ✅ Novo | detectHashAlgorithm (argon2id/bcrypt/phpass); needsRehash flag para lazy migration; 14 RED tests |
| `src/lib/userStoreTypes.ts` | ✅ Novo | Types unificados User/NewUser (backend-agnostic) |
| `src/lib/userStore.ts` | ✅ Refactor | InMemoryUserStore (interface stable; Wave 11.1 troca por DrupalUserStore MySQL) |
| `src/lib/userService.ts` + test | ✅ Novo | createUser + validateCredentials + Zod schemas com preprocess (trim+lowercase); 14 RED tests |
| `package.json` | ✅ Reformulado V3 | Removed `postgres`; added `mysql2@3.x`, `bcryptjs`, `@types/bcryptjs` |
| `argon2@0.44.0` native binding | ✅ Aprovado + funcional | OWASP 2026 hash padrão para users novos |

#### Pendente Wave 11.1 (próxima sessão)

| Item | Risco |
|---|---|
| `src/lib/drupalUserStore.ts` (Drizzle MySQL impl) | LOW — interface estável |
| `src/db/index.ts` (mysql2 pool + Cloud SQL Proxy) | MED — precisa autorização gcloud para validar HML |
| `src/auth.ts` (NextAuth v5 Credentials provider) | LOW — wiring straight |
| 5 route handlers `/api/auth/*` | LOW — pattern conhecido |
| Phpass `$S$` verifier OU force password-reset legacy | MED — decisão de UX |
| SMTP nodemailer setup | LOW — env config |
| Cloud SQL Proxy runbook | MED — depende ops/team approval |

#### Gates Wave 11 V3 spike

```
typecheck   ✅
lint        ✅
test        ✅ 45 files / 379 tests (+29 vs Wave 11.2 inicio)
build       ✅
coverage    melhorada (em verify final)
```

#### Q-PHASE5-FIRESTORE-01 (nova — aguardando owner input)

Owner mencionou Firestore existente em outro projeto GCP. gcloud queries
foram bloqueadas pelo classifier (production read). Owner precisa rodar
manualmente OU autorizar para Wave 11.1.

### Wave 11.2 — Segundo passe adversarial + estratégia V2 (fechada 2026-06-16)

Após decisão Q-FE-AUTH-01 V2 (own users DB, sem Drupal bridge, sem SSO/OIDC),
quatro reviews adversariais profundos (paralelos): auth/security, service layer,
route handlers, config/build/TDD. **27 findings novos** (não cobertos Wave 11.1).
**12 fixes aplicados** (todos HIGH + MED prioritários) com TDD strict, gates verdes.

#### Fixes HIGH/MED aplicados (12)

| ID | Sev | File | Bug + Fix |
|---|---|---|---|
| **CFG-V2-CSP-EVAL** | HIGH | `next.config.ts:23` | Removido `'unsafe-eval'` do script-src CSP (não necessário pro Next 16 SSR, permissão excessiva). |
| **CFG-V2-CSP-IMG** | MED | `next.config.ts:26` | `img-src https:` apertado para `https://*.dasa.com.br` (matching remotePatterns). |
| **SEC-V2-02** | HIGH | `src/lib/drupal.ts` | `MAX_DRUPAL_RESPONSE_BYTES=5MiB` cap em Content-Length — defesa contra Drupal comprometido/proxy malicioso mandar 5GB → OOM. RED test cobre. |
| **SVC-V2-06** | HIGH | `src/lib/drupal.ts` + `src/lib/apigee.ts` | LRU cache stampede dedup: `pendingFetches` Map dedup in-flight (N requests concorrentes mesma key → 1 fetch). RED test cobre Drupal. |
| **SVC-V2-07** | HIGH | `src/lib/sandbox/specUtils.ts` | `maxAliasCount: 128` em `yaml.load` — defesa YAML billion laughs / bomb. parseSpec retorna null em throw. |
| **RT-V2-10** | HIGH | `src/lib/httpGuards.ts` | `checkBodySize(req, requestId?)` agora aceita requestId; 413 retorna com `jsonHeaders(rid)`. UUID fallback se omitido. RED tests cobrem. |
| **SEC-V2-01** | MED | `src/proxy.ts` | `constantTimeEquals` em CSRF Origin check — defesa timing oracle. |
| **SEC-V2-06** | MED | `src/lib/sandbox/sandboxService.ts` | Content-Type validation no spec download — bloqueia `application/javascript` etc. RED test cobre. |
| **SVC-V2-13** | MED | `src/lib/sandbox/sandboxService.ts` | DRUPAL_BASE_URL ausente + URL relativa → AppsServiceError 500 com cause (antes vague fetch error). RED test cobre. |
| **SEC-V2-08** | MED | `src/lib/env.ts` | `AUTH_SECRET` rotation list (comma-separated, ≥32 chars cada) — suporta NextAuth v5 zero-downtime rotation. 3 RED tests. |
| (Phase 5 prep) | MED | `.env.example` + `src/lib/env.ts` | Adicionado `DATABASE_URL`, `ARGON2_*` (memory/time/parallelism OWASP 2026), `SMTP_TLS`. Test cobre defaults. |
| (defensive) | LOW | drupal.ts + sandboxService.ts | `headers?.get?.()` chains — defensive para mocks de test sem Headers-like. |

#### LOW deferred (15)

Refactor/Phase 6/Phase 5 setup. Documentados no review consolidado.

#### Gates Wave 11.2 (final)

```
typecheck   ✅
lint        ✅ 0 errors 0 warnings
test        ✅ 43 files / 350 tests (+14 vs Wave 11.1)
build       ✅ 17 endpoints + proxy + robots
coverage    92.85% stmts (+0.36) / 82.99% branches (+0.76) / 93.68% funcs / 93.9% lines
```

#### Estratégia V2 cravada (2026-06-16)

Owner direcionou: "fluxo Drupal padrão re-implementado em Node, sem SSO/OIDC,
sem bridge Drupal, Drupal removido em etapas, React legado sumirá". Implicações:

1. **Wave 11 = NextAuth v5 + own users DB Postgres** (Q-FE-AUTH-01 V2 — ver `_meta/q-fe-auth-01-decision-2026-06-16.md`)
2. **AD3/AD5/AD7/AD10/AD11/AD12 removidos do escopo Phase 2** (Drupal-only writes; Drupal vai sumir)
3. **Q-ADMIN-03/04/MODULES-01/PLATFORM-SYNC-01 resolved** (not applicable)
4. **Phase 2 revisada: 20/25 portados (80%)** → 25/25 após Wave 11 (W11 = 5 auth endpoints)
5. **Phase 6 cutover plan:** Drupal desligado + `devportal-react/` apagado + Postgres na VM HML

### Wave 11.1 — Review adversarial profundo + TDD sweep (fechada 2026-06-16)

Três passes adversariais paralelos (Agent Explore) sobre 49 arquivos (auth/security
+ service layer + 20 route handlers) + coverage gap analysis. **31 findings**;
**16 fixes aplicados** com TDD strict (RED tests primeiro), **3 falsos positivos
descartados**, **12 LOW deferred com nota**.

#### Fixes HIGH aplicados (6)

| ID | File:line | Bug | Fix |
|---|---|---|---|
| SEC-01 | `httpGuards.ts:17` | `bytes <= MAX_BODY_BYTES` aceitava negativos (CWE-191 underflow). Atacante: `Content-Length: -1` + body 10MB passava cap. | Rejeitar `bytes < 0` explicitamente + 2 RED tests |
| SVC-03 | `adminService.ts:128` | Drupal JSON:API serializa `status` como bool/string/number entre versões — só `typeof === 'boolean'` capturava. | `coerceDrupalBool()` aceita boolean/`"1"`/`1`/`"true"` (e false variants) + 4 RED tests |
| SVC-04 | `sandbox/sandboxService.ts:113` | `throw new Error()` sem `cause` no download da spec OpenAPI. Ops perdia causa raiz (403 Drupal, network reset). | `AppsServiceError` 502 + `cause` chain + RED test |
| SVC-05 | `sandbox/sandboxService.ts:59-64` | `FORBIDDEN_HEADERS` não bloqueava `Cookie`/`Authorization` — SSRF-with-creds (sandbox spoofa identidade do user). | Adicionado `cookie`, `authorization` ao set + RED test |
| RT-01/04/08 | 16 route handlers | `x-request-id` ausente em respostas error/204/401 + alguns success. Cloud Logging perdia correlação. | `responseHeaders.ts` helper (`jsonHeaders`/`correlationHeaders`) + UUID fallback + RED tests em products route |
| RT-02 | `apps/[app]/credentials/route.ts:23` | `app` param sem regex check (siblings validam) — path injection downstream. | `isValidAppPath()` antes do service + 400 response com requestId |

#### Fixes MED aplicados (10)

| ID | File:line | Bug | Fix |
|---|---|---|---|
| SEC-02 | `logRedact.ts:13` | `value.length <= keep` retornava `'****'` completo — audit log de userIds curtos viraram indistinguíveis | Preserva 1º char (`'b****'` em vez de `'****'`) + tests atualizados |
| RT-03 | `apps/route.ts`, `apps/[app]/route.ts` | 400 para Zod semantic validation (deveria 422) — adminService já usa 422, inconsistência | Mudado para 422 + tests atualizados |
| RT-05 | `adminGuard.ts:12` | Fallback `'-'` se x-request-id ausente — perdia traceability se proxy bypassed | `crypto.randomUUID()` fallback |
| RT-09 | `apps/route.ts`, `apps/[app]/route.ts` | Zod errors com `.flatten().fieldErrors` (array) vs `details: Record<string, string>` truncado em adminService | Extraído `zodIssuesToDetails()` com `.slice(0, 200)` (CWE-209 defense pattern) |
| RT-12 | `apps/[app]/route.ts`, `credentials/[key]/route.ts`, `revoke/route.ts` | Regex inline (`APP_PATH_PARAM`, `CONSUMER_KEY_PATTERN`) duplicados em 3 routes — validators.ts já existia | Substituído por `isValidAppPath()` / `isValidConsumerKey()` |
| SVC-08 | `partnerAccess/config.ts:17-18` | `apiProducts: z.array(z.string())` aceita string vazia | `.min(1)` em cada string |
| (cobertura) | `proxy.ts` | 0% — estava em `exclude` do vitest.config.ts (edge runtime mock complexo) | `proxy.test.ts` com 12 testes (CSRF block/pass, x-request-id gen/echo); removido do exclude |
| (cobertura) | `responseHeaders.ts` | helper novo precisa cobertura | `responseHeaders.test.ts` |
| (cobertura) | route handlers | x-request-id propagation não verificado por test | 4 RED tests em `products/route.test.ts` (representante) |
| (cobertura) | `adminService.test.ts` | Drupal type variants (status) sem cobertura | 4 RED tests para `coerceDrupalBool` |

#### Falsos positivos descartados (3)

- **SVC-01** (apigee.ts cache key encoding mismatch) — `decodeURIComponent(match[1])` é correto: URL contém email encoded, `match[1]` é encoded, decode produz literal que bate com `developer:${email}` set
- **RT-06/07/10** — agente sub-reviewou e disse "no bug" (status code correto, defensive pattern intencional, 400 vs 422 distinção correta)
- **SVC-02** (race condition `runtimeOverride`) — já documentado inline com Q-ADMIN-04 deferred para Phase 6 storage

#### LOW deferred (12)

Refactor/polish/observabilidade sem impact direto — registrados em handoff doc.

#### Gates Wave 11.1 (final)

```
typecheck  ✅
lint       ✅ 0 errors 0 warnings
test       ✅ 43 files / 336 tests (era 41/311 — +13 RED tests)
build      ✅ 17 endpoints + proxy + robots
coverage   92.49% stmts (+0.17) / 82.23% branches (+0.36) / 92.85% funcs / 93.52% lines
```

### Wave 10 fechada (2026-06-16) — Phase 2 progresso

**Endpoints portados (20):**
```
Catalog/Products (5):    list, by-id, by-slug, sandbox, products
Apps/Credentials (8):    GET list/detail/credentials list + POST/PUT/DELETE + revoke + delete-credential
Profile/Workspace (2):   profile, workspace
Admin reads (4):         overview, catalog list, catalog item, partner-access GET
Admin writes (1):        partner-access POST (save com in_memory_only, Q-ADMIN-04)
Health/robots (2):       /api/health, /robots.txt
```

**Endpoints pending (5):**
- A1-A5 (5 auth): Wave 11 NextAuth + own users DB (Q-FE-AUTH-01 V2 2026-06-16 — ver `_meta/q-fe-auth-01-decision-2026-06-16.md`)

**Endpoints out of scope V2 (7 Drupal-only) — removidos em 2026-06-16:**
- ~~AD3 POST /admin/catalog~~ — Drupal vai sumir; apidoc migra Phase 4 (CMS final)
- ~~AD5 PATCH /admin/catalog/[id]~~ — idem
- ~~AD6 GET /admin/modules~~ — Drupal-only feature; sem sentido portar
- ~~AD7 POST /admin/modules/[name]/[op]~~ — idem
- ~~AD10 GET /admin/platform-sync~~ — cron Drupal vai sumir
- ~~AD11 POST /admin/platform-sync/discovery~~ — idem
- ~~AD12 POST /admin/platform-sync/audit/reconcile~~ — idem

**Estratégia V2 (2026-06-16):** Drupal será **removido em etapas**. Portal Phase 5+ tem own users DB no BFF; admin features Drupal-only não são portadas (intencionalmente). `devportal-react/` legacy folder será apagada em Phase 3/6 quando UI inteira estiver em Next App Router.

**Defesas em camadas estabelecidas:**
1. CSRF (proxy.ts Origin === Host) — proxy.test.ts cobertura full em Wave 11.1
2. LRU caches separados (apiProducts 60s + developers 5min)
3. Retry 429/503 em mutations com Retry-After parse
4. Zod `.strict()` schemas + DRR-010/011/012 enforcement
5. Body cap 10 KiB (geral) + 64 KiB (sandbox específico) — bloqueia negativos (CWE-191) desde Wave 11.1
6. SSRF guard `.dasa.com.br` allowlist + RFC 1918 block
7. Log redaction (PII truncation `AbcD****`) — preserva 1º char para correlação (Wave 11.1)
8. Audit log estruturado em admin actions (JSON Cloud Logging)
9. extractUpstreamStatus distingue 502 (upstream) vs 500 (local bug)
10. `x-request-id` echo em todas responses (success/error/204) via `jsonHeaders` helper — Wave 11.1
11. Memory index O(1) catalog lookup (Map + Drupal LRU)
12. validators compartilhados (DRY) — NID, App, Slug, Key patterns — Wave 11.1 propaga em todos routes
13. Validation errors com `details: Record<string, string>` (field-level) + truncate 200 chars (CWE-209 fix)
14. AppsServiceError com `Error.cause` chain — Wave 11.1 estende para sandbox spec download
15. Sandbox bloqueia headers de credencial (Cookie, Authorization) — SSRF-with-creds defense, Wave 11.1
16. Drupal type coercion robusta (boolean/"1"/"0"/1/0/"true"/"false") — Wave 11.1
17. 422 (não 400) para Zod semantic validation — alinhamento RFC, Wave 11.1
18. UUID fallback em adminGate + routes quando x-request-id ausente — Wave 11.1
19. Zod `.min(1)` em arrays partnerAccess (rejeita strings vazias) — Wave 11.1

---

## Next 16 breaking changes descobertos no scaffold

| Change | Onde aplicar |
|---|---|
| `middleware.ts` → **`proxy.ts`** (rename + export `proxy` function) | Já aplicado em `src/proxy.ts`. NÃO criar `middleware.ts` novo. Doc: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md` |
| `process.env.NODE_ENV` é readonly nos types | Em testes que modificam env, fazer cast: `(process.env as Record<string, string \| undefined>)` |
| Vitest 4 + jsdom + Next 16 — sem incompatibilidades observadas em Phase 1.1 | — |

---

## Lições críticas — NÃO REPETIR

| Bug original (devportal-react Wave 4.1) | Como NÃO repetir aqui |
|---|---|
| `ErrorBoundary.tsx defaultReset → window.location.reload()` causou LOOP INFINITO em HML 30+ min | NUNCA reload automático em error boundary. Botão **manual** de retry. Vide `src/app/error.tsx` — usa `reset()` do App Router. |
| `routes.tsx const X = lazy(() => import(...))` sem `.catch()` → chunk failure pendurada cacheada pelo React.lazy | Phase 3: SEMPRE wrapping `next/dynamic` ou `lazy` com `.catch(() => fallback)`. Helper em `src/lib/safeImport.ts`. |
| `useLoader([fallbackMessage, load])` — function como dep → infinite re-render React 19 strict | useCallback no caller OU não passar function como dep |
| Drupal `apigee_jwt_signing_private_key` em KVM → secret leak risk | BFF Node: Service Account via Workload Identity, NUNCA env var |
| Wave 4 criou `listExtractors-*.js` `productsPolicy-*.js` chunks shared lazy → cadeia de imports dinâmicos quebrou | utilities ficam **inline** no bundle principal — sem `manualChunks` para utility code |
| `npm run lint+typecheck+test+build` verdes ≠ runtime OK | Phase 3+: smoke browser real (Playwright local + abrir `npm run preview`) ANTES de qualquer deploy |
| Snapshot index.html + assets misturado (Wave 2.1 HTML + Wave 4.1 CSS) | Deploy ATÔMICO HTML+JS+CSS+chunks juntos. Cloud Run revisões já são atômicas. |
| Bulk de 4 waves no mesmo dia → rollback emergencial | Deploy **incremental** — 1 endpoint/feature por vez + smoke + 24h validação |

---

## Regras operacionais (do master-prompt §1)

- **GCP**: apenas `list/describe/get-iam-policy`/logs/SSH-inspeção. Sem mutação sem aprovação explícita.
- **Ambiente**: HML é o único alvo operacional.
- **Mocks**: HML nunca usa mock.
- **Apigee sensível**: React/browser **NUNCA** chama Apigee Management API. BFF Node usa Service Account HML com `roles/apigee.environmentAdmin` em env `hml`.
- **Segredos**: nunca em claro. Apenas nome/tipo em código.
- **Remoção**: nenhuma remoção de Drupal+React legado sem checklist Phase 6 aprovado por humano.
- **Fonte de verdade**: (1) Código observado → (2) HML real (read-only) → (3) `docs/` → (4) Notion. Conflito → `10-open-questions.md` + parar.

---

## Review consolidado Phase 1 + 1.1 (2026-06-15)

Dois passes adversariais (Agent Explore) sobre o scaffold + decisões: 12 findings no primeiro (Phase 1), 25 no segundo "very thorough" (Phase 1.1). Total 37; **20 aplicados, 5 docs-only, 12 deferred com ID**.

**Aplicados no Phase 1:**
- ✅ `src/lib/safeImport.ts` + 3 testes — wrapper com `.catch()` para dynamic imports
- ✅ Vitest coverage threshold 80/75 em `vitest.config.ts`
- ✅ `lint:fix`, `test:coverage` scripts
- ✅ tsconfig target `ES2022`
- ✅ NEXTAUTH_URL vazio em `.env.example`
- ✅ page.test.tsx reescrito (sanity wiring only, comentário sobre RSC)
- ✅ `.nvmrc` Node 26.3.0
- ✅ README + este AGENTS.md com contexto completo

**Aplicados no Phase 1.1 (deep review):**
- ✅ Removido boilerplate Vercel (`page.tsx`, `page.module.css`, `public/*.svg`)
- ✅ `src/app/layout.tsx` metadata DASA (lang pt-BR, title/description, robots noindex Phase 1)
- ✅ `src/app/page.tsx` placeholder DASA-aware
- ✅ `src/app/error.tsx` — App Router error boundary com retry MANUAL (sem reload auto)
- ✅ `src/app/not-found.tsx` — 404 PT-BR
- ✅ `src/app/loading.tsx` — Suspense fallback root
- ✅ `src/app/api/health/route.ts` — Cloud Run readiness (resolveu FU-01)
- ✅ `src/proxy.ts` (era `middleware.ts` — Next 16 rename) — X-Request-ID
- ✅ `src/lib/env.ts` + 4 testes — Zod schema lazy parsing, required-in-prod
- ✅ `next.config.ts` security headers (CSP, HSTS, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, X-Content-Type-Options) + `poweredByHeader: false` + `images.remotePatterns` DASA
- ✅ tsconfig strict++ (`allowJs: false`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `forceConsistentCasingInFileNames`)
- ✅ `.env.example` — `MIGRATION_USE_MOCK`, `NEXT_TELEMETRY_DISABLED=1`
- ✅ `.editorconfig`, `.dockerignore`
- ✅ `@vitest/coverage-v8` instalado

**Aplicados no Phase 1.4 (finalização — 8 bugs latentes + spike Phase 2 Wave 0):**
- ✅ `/api/spike/apigee/products` gateado por `NODE_ENV` (404 em prod — defesa em camadas)
- ✅ Coverage rodado pela 1ª vez: thresholds 80/75/80/80 passing (96.92 / 79.41 / 100 / 100)
- ✅ `page.test.tsx` reescrito p/ testar `Home` real (era stub Hello)
- ✅ `instrumentation.ts` criado — fail-fast de env no startup do server (era lazy via getEnv())
- ✅ `package.json` engines: `node >=22, npm >=10` (era flutuante)
- ✅ `src/app/api/spike/apigee/products/route.test.ts` — 4 testes (gating + happy + error + non-Error)
- ✅ `vitest.config.ts` exclude reorganizado (page.tsx sai do exclude; proxy.ts entra)
- ✅ `eslint.config.mjs` ignora `coverage/**` (warnings de arquivos auto-gerados v8)
- ✅ `src/lib/apigee.ts` + 5 testes — cliente Apigee Management API via google-auth-library + ADC
- ✅ `src/lib/apigee.test.ts` — mock com classe ES (arrow function não é constructor — bug peguei)

**Aplicados no Phase 1.3 (polish — 8 melhorias):**
- ✅ `/api/health` HEAD agora com `Content-Type` matching GET (RFC 9110 §9.3.2)
- ✅ `src/app/api/health/route.test.ts` — 3 testes (GET, HEAD, CWE-200 sanity)
- ✅ `vitest.config.ts` exclude cobre todos UIs Phase 1.1/1.2 (`error.tsx`, `not-found.tsx`, `loading.tsx`, `global-error.tsx`, `robots.ts`)
- ✅ `globals.css` — `font-family` usa `var(--font-geist-sans)` (era Arial fallback derrotando next/font); removidos `max-width: 100vw` e `overflow-x: hidden` (anti-padrões)
- ✅ `src/app/robots.ts` — server-side robots.txt (Phase 1: `disallow: '/'`)
- ✅ `safeImport.ts` JSDoc com 2 exemplos (`React.lazy` + uso direto)
- ✅ `global-error.tsx` comentário explica porquê inline styles + system fonts

**Aplicados no Phase 1.2 (review cirúrgico dos 4 routes + boundaries — 17 bugs achados, 15 fixed):**
- ✅ `src/proxy.ts` — bug: X-Request-ID não propagava p/ handler downstream (só na response). Fix: `new Headers(request.headers).set()` antes de `NextResponse.next()`.
- ✅ `src/proxy.ts` matcher — exclui `api/health` (probes Cloud Run não geram UUID/log a cada 1-2s).
- ✅ `src/app/api/health/route.ts` — removidos `process.pid/uptime/node` (CWE-200 info disclosure em endpoint público); adicionado handler `HEAD`; `Cache-Control: no-store` + `Pragma: no-cache`.
- ✅ `src/app/global-error.tsx` — criado. Captura erros NO root layout (que `error.tsx` não cobre per doc Next 16). HTML+body próprios, zero deps.
- ✅ `src/app/error.tsx` — migrado de `reset()` → `unstable_retry()` (Next 16.2.0+, doc linha 329). Sanitiza `error.message` em prod (mostra só `digest`).
- ✅ `src/app/not-found.tsx` — `export const metadata` com título "Página não encontrada"; trocou `<section>` por `<main>` (a11y).
- ✅ `src/app/layout.tsx` — removido `Geist_Mono` (importado mas não consumido); reforçado comentário ⚠️ p/ flipar `robots.index` em Phase 6 cutover.

**Verificações contra docs Next 16** (caminhos relativos a `node_modules/next/dist/docs/`):
- `01-app/03-api-reference/03-file-conventions/error.md` linha 329: `unstable_retry` prop confirmada Next 16.2.0+
- `01-app/03-api-reference/03-file-conventions/route.md` linha 24: HEAD listado entre métodos suportados
- `01-app/03-api-reference/03-file-conventions/not-found.md` linha 185: Next injeta `<meta robots noindex>` automático em 404
- `01-app/03-api-reference/03-file-conventions/proxy.md` linhas 32, 60: export `proxy` named OU default — ambos OK

**Findings ainda abertos:**

| ID | Severidade | Item | Owner phase |
|---|---|---|---|
| Q-FE-AUTH-01 | HIGH | NextAuth v5.0-beta.31 é beta há 31 versões — pesquisar v4 LTS / Auth0 / Keycloak antes de Phase 5 | 5 |
| Q-FE-ECON-01 | HIGH | Custo de oportunidade Opção C vs reparar Wave 0 documentado em `_meta/checkpoint-2-decision-2026-06-15.md §Fatores descartados` | doc |
| Q-FE-SA-01 | MED | SA Apigee não validada contra 32 endpoints — spike antes de Phase 2 | 2 |
| Q-FE-CONTENT-01 | MED | Drupal headless JSON:API vira débito Phase 6 (CMS final TBD) | 4 |
| ~~FU-01~~ | ~~LOW~~ | `/api/health` route handler — **RESOLVIDO em Phase 1.1** | — |
| FU-03 | LOW | Dockerfile dedicado (`gcloud run deploy --source .` cobre por enquanto) | 6 |
| FU-04 | LOW | cloudbuild.yaml / GH Actions CI | 6 |
| FU-05 | LOW | CODEOWNERS (quando houver repo Git shared team) | 5/6 |
| FU-07 | LOW | Logger estruturado (substituir `console.error` em `safeImport.ts`) | 2 |
| FU-08 | LOW | Prettier dedicado | n/a (eslint-config-next formata) |
| FU-09 | LOW | LICENSE / proprietary header | aguardando decisão owner |

Vide `../../docs/migration-drupal-react/_handoffs/2026-06-15-phase1-complete.md` para handoff completo.

---

## Como começar uma sessão LLM nova (atualizado 2026-06-16 pós-Wave 10)

### Comando único para retomar trabalho

```bash
cd /Users/slack/documents/DASA/frontend/devportal-next && \
  echo "=== Status Phase 2 ===" && \
  ls src/app/api/portal/ -R | grep route.ts | wc -l && echo "route files" && \
  echo "=== Gates ===" && \
  npm run typecheck 2>&1 | tail -3 && \
  npm run lint 2>&1 | tail -3 && \
  npm run test 2>&1 | tail -7 && \
  echo "=== Próximas waves ===" && \
  echo "W11 (auth): bloqueado por Phase 5 NextAuth setup" && \
  echo "AD3/AD5 (Drupal writes): aguarda Q-ADMIN-03" && \
  echo "AD6/AD7/AD10/AD11/AD12: aguardam Q-ADMIN-MODULES-01 + Q-ADMIN-PLATFORM-SYNC-01"
```

### Leitura obrigatória (ordem)

1. `../../docs/migration-drupal-react/_meta/checkpoint-2-decision-2026-06-15.md` — decisão arquitetural Opção C
2. `../../docs/migration-drupal-react/_meta/phase-2-completion-plan.md` — plano completo waves 0-11
3. Este `AGENTS.md` inteiro — contexto + lições críticas
4. `../../docs/migration-drupal-react/10-open-questions.md` — Q-ADMIN-* e Q-FE-AUTH-01
5. README.md neste diretório — comandos + estado atual

### Antes de qualquer código novo

1. **Verificar HML estado**: `curl -sI https://portal-desenvolvedor-01-hml.dasa.com.br/` (bundle Wave 0 ainda servindo — Drupal+React legado em "modo manutenção").
2. **Rodar gates locais**: `npm run typecheck && npm run lint && npm run test && npm run build`.
3. **Ler doc Next 16 relevante**: `ls node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/` para a feature que vai usar.
4. **TDD strict**: para cada novo endpoint/lib — escrever test (RED), implementar mínimo (GREEN), refactor.
5. **Adversarial review obrigatório**: após cada Wave, dispatch Agent Explore com prompt "encontre bugs reais — não elogie", triagem por severity, aplicar HIGH fixes antes de avançar.

### Lições críticas cravadas (memory + projeto)

- **NÃO confiar em status "BLOCKED" sem investigar** — Wave 8 (sandbox) era "BLOCKED" no doc mas era status outdated. Validar contra HML real.
- **Edits em arquivos sem Read prévio falham silenciosamente** — sempre Read antes de Edit (Wave 9.1 lost some fixes inicialmente).
- **DRY desde o começo** — Wave 9.1 descobriu 3 cópias diferentes de NID_PATTERN espalhadas. Extract validators.ts cedo.
- **Type coercion robusta em Drupal JSON:API** — Drupal pode serializar mesmo campo como boolean/number/string dependendo da versão (Wave 9.1 fix TYPE-STATUS).
- **CSRF via Origin === Host** funciona pra 99% dos cenários, NextAuth v5 fará step-up para mutations sensíveis.
- **`Cache-Control: no-store`** em todos `/api/portal/*` — Backend LRU cobre, frontend não deve cachear (RBAC varia por user).
