# Phase 6 — Deployment to VM HML

Runbook completo para deploy do `devportal-next` na VM existente
`linux-apigee-portal-drupal-hml-001` (mesma VM do Drupal+React legacy).

**NÃO Cloud Run. NÃO Docker.** Cravado pelo owner em 2026-06-16.

## Arquitetura

```
[Cloud Load Balancer 34.36.132.231]
       ↓ HTTPS
[VM linux-apigee-portal-drupal-hml-001]
       ↓
[Nginx :443] reverse proxy
       ↓ http://127.0.0.1:3000
[systemd devportal-next.service]
       ↓ Node 26 server.js standalone
       ↓
[Cloud SQL Proxy 127.0.0.1:3306]
       ↓ private VPC
[Cloud SQL HML apigee-portal-drupal-hml — MySQL 8.0.41]
       ↓
[Drupal users_field_data table — shared during transition]
```

## Files entregues (Phase 6 batch)

```
deploy/
├── systemd/
│   ├── devportal-next.service       # Node BFF systemd unit
│   └── cloud-sql-proxy.service      # MySQL proxy systemd unit
├── nginx/
│   └── devportal-next.conf          # Reverse proxy + SSL + headers
├── scripts/
│   ├── deploy.sh                    # rsync standalone → VM + restart
│   ├── smoke-check.sh               # Post-deploy validation
│   └── smoke-check.test.sh          # Self-test do smoke-check.sh
└── README.md                        # Este arquivo
```

## Setup inicial na VM (one-time)

```bash
# 1. SSH na VM (read-only inspection se possível; mutation = ops time)
gcloud compute ssh linux-apigee-portal-drupal-hml-001 \
  --zone us-central1-a --tunnel-through-iap \
  --project prj-apigee-diag-hml

# Dentro da VM:

# 2. Criar appuser (não-privilegiado)
sudo useradd -r -m -d /home/appuser -s /usr/sbin/nologin appuser

# 3. Criar /opt/devportal-next
sudo mkdir -p /opt/devportal-next /var/log/devportal-next /etc/devportal-next
sudo chown -R appuser:appuser /opt/devportal-next /var/log/devportal-next
sudo chmod 750 /etc/devportal-next

# 4. Env file (NÃO commitar — secrets reais via Secret Manager)
sudo tee /etc/devportal-next/env >/dev/null <<'EOF'
NODE_ENV=production
PORT=3000
HOSTNAME=127.0.0.1

# NextAuth (Phase 5 Wave 11.1)
AUTH_SECRET=<openssl rand -base64 48>
AUTH_TRUST_HOST=true
NEXTAUTH_URL=https://portal-desenvolvedor-01-hml.dasa.com.br

# Cloud SQL HML via Cloud SQL Proxy local
DATABASE_URL=mysql://appuser@127.0.0.1:3306/devportal

# Apigee HML
APIGEE_ORG=prj-apigee-diag-hml
APIGEE_ENV=hml
DRUPAL_BASE_URL=https://portal-desenvolvedor-01-hml.dasa.com.br

# SMTP fora de escopo por enquanto
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
SMTP_TLS=true

# argon2id tuning OWASP 2026
ARGON2_MEMORY_COST=19
ARGON2_TIME_COST=2
ARGON2_PARALLELISM=1

# Telemetria off
NEXT_TELEMETRY_DISABLED=1
EOF

sudo chmod 600 /etc/devportal-next/env
sudo chown appuser:appuser /etc/devportal-next/env

# 5. Instalar Node 26.3.0 (alinhar com .nvmrc do repo)
curl -fsSL https://nodejs.org/dist/v26.3.0/node-v26.3.0-linux-x64.tar.xz | \
  sudo tar -xJ -C /opt
sudo ln -sf /opt/node-v26.3.0-linux-x64/bin/node /usr/local/bin/node
sudo ln -sf /opt/node-v26.3.0-linux-x64/bin/npm /usr/local/bin/npm

# 6. Instalar Cloud SQL Proxy v2
curl -fsSL "https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/v2.13.0/cloud-sql-proxy.linux.amd64" \
  -o /tmp/cloud-sql-proxy
sudo install -m 0755 /tmp/cloud-sql-proxy /usr/local/bin/cloud-sql-proxy

# 7. Instalar systemd units
sudo install -m 0644 deploy/systemd/devportal-next.service /etc/systemd/system/
sudo install -m 0644 deploy/systemd/cloud-sql-proxy.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cloud-sql-proxy
# devportal-next só após primeiro deploy:
# sudo systemctl enable devportal-next

# 8. Configurar Nginx vhost
sudo install -m 0644 deploy/nginx/devportal-next.conf /etc/nginx/sites-available/
sudo ln -sf /etc/nginx/sites-available/devportal-next.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

## Deploy (cada release)

```bash
# Local:
npm run build  # gera .next/standalone
./deploy/scripts/deploy.sh

# Após deploy, validar:
./deploy/scripts/smoke-check.sh

# Logs em tempo real (VM):
gcloud compute ssh linux-apigee-portal-drupal-hml-001 \
  --zone us-central1-a --tunnel-through-iap \
  --command 'sudo journalctl -u devportal-next -f'
```

## Rollback

```bash
# VM (SSH):
sudo systemctl stop devportal-next
PREVIOUS="$(ls -dt /opt/devportal-next.previous-* | head -1)"
test -n "$PREVIOUS"
sudo mv /opt/devportal-next /opt/devportal-next.failed-$(date +%s)
sudo mv "$PREVIOUS" /opt/devportal-next
sudo systemctl start devportal-next
```

## Phase 6 parallel-run (transição segura)

1. **Phase 6.1**: Nginx serve Drupal em `/` + devportal-next em `/next/*` (config comentada no devportal-next.conf — descomentar quando pronto).
2. **Phase 6.2**: smoke checks OK por 7 dias → flipar Nginx para devportal-next em `/`.
3. **Phase 6.3**: monitorar 7 dias, depois remover Drupal+React.

## Open questions ainda relevantes (Q-DEPLOY-VM-*)

- Q-DEPLOY-VM-01: conflito de portas Drupal :9000 vs Next :3000 — RESOLVIDO (ports diferentes).
- Q-DEPLOY-VM-02: SA acesso Apigee — usar Workload Identity Federation (preferred) OU SA key file `/etc/devportal-next/sa-apigee.json` (chmod 600 appuser).
- Q-DEPLOY-VM-03: logs → journalctl + Cloud Ops Agent. Configurar rotação via `/etc/systemd/journald.conf`.
- Q-DEPLOY-VM-04: Node version mgmt — fixed em /opt/node-v26.3.0; troca exige re-link + restart.
- Q-DEPLOY-VM-05: systemd Restart=on-failure com backoff (5 retries em 5min).
- Q-DEPLOY-VM-06: smoke-check.sh roda manual; CI/CD futuro (Phase 6+) automatiza.

## Riscos residuais Phase 6

| Risco | Mitigação |
|---|---|
| Cloud SQL Proxy down → BFF não conecta MySQL | systemd Restart=on-failure + alert Cloud Monitoring |
| Nginx + Node race em startup | systemd `After=nginx.service` + Nginx `proxy_connect_timeout 60s` |
| Drupal e Next BFF escrevem na mesma users_field_data | Phase 6.1 BFF read-only; writes só Drupal até cutover |
| Memória VM compartilhada (Drupal + Next) | Monitor `/var/log/devportal-next.access.log` + `htop`; vertical scale se >80% |
| SSL cert expira (atualmente 2026-04-02) | Renovar via cert-manager OU Cloud Load Balancer managed cert |
