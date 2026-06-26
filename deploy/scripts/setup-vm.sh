#!/usr/bin/env bash
# Phase 6 — Setup one-time da VM HML para hospedar devportal-next.
#
# Roda LOCAL — envia comandos via gcloud SSH + IAP para a VM
# `linux-apigee-portal-drupal-hml-001` em `prj-apigee-diag-hml`.
#
# Cria:
# - appuser (não-privilegiado) + dirs /opt/devportal-next /var/log/devportal-next /etc/devportal-next
# - Instala Node 26.3.0 binary em /opt/node-v26.3.0-linux-x64 + symlink /usr/local/bin/node
# - Instala Cloud SQL Auth Proxy v2 em /usr/local/bin/cloud-sql-proxy
# - Installs systemd units (devportal-next.service + cloud-sql-proxy.service)
# - Install Nginx vhost (sites-available + sites-enabled symlink)
# - reload systemd + nginx
#
# NÃO popula /etc/devportal-next/env (secrets reais) — você faz manualmente
# após este setup. Template está em deploy/README.md.

set -euo pipefail

PROJECT="${GCP_PROJECT:-prj-apigee-diag-hml}"
ZONE="${GCP_ZONE:-us-central1-a}"
VM="${VM_NAME:-linux-apigee-portal-drupal-hml-001}"
NODE_VERSION="${NODE_VERSION:-26.3.0}"
CSP_VERSION="${CSP_VERSION:-v2.13.0}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=== Setup VM HML para devportal-next ==="
echo "  Project: $PROJECT"
echo "  VM:      $VM ($ZONE)"
echo "  Node:    $NODE_VERSION"
echo "  CSP:     $CSP_VERSION"
echo

read -p "Confirmar setup one-time? [y/N]: " confirm
if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
  echo "Setup abortado."
  exit 0
fi

echo "==> 1/5 — Upload systemd + nginx configs para staging /tmp"
gcloud compute scp \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  "$DEPLOY_DIR/systemd/devportal-next.service" \
  "$DEPLOY_DIR/systemd/cloud-sql-proxy.service" \
  "$DEPLOY_DIR/nginx/devportal-next.conf" \
  "$VM:/tmp/devportal-next-setup/"

echo "==> 2/5 — Cria appuser + dirs + permissions"
gcloud compute ssh \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  "$VM" \
  --command "sudo bash -lc '
    set -euo pipefail
    # appuser não-privilegiado
    if ! id appuser >/dev/null 2>&1; then
      useradd -r -m -d /home/appuser -s /usr/sbin/nologin appuser
    fi
    mkdir -p /opt/devportal-next /var/log/devportal-next /etc/devportal-next
    chown -R appuser:appuser /opt/devportal-next /var/log/devportal-next
    chmod 750 /etc/devportal-next
    echo \"OK: appuser + dirs criados\"
  '"

echo "==> 3/5 — Instala libatomic1 (Node 26+ runtime dep) + Node $NODE_VERSION"
gcloud compute ssh \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  "$VM" \
  --command "sudo bash -lc '
    set -euo pipefail
    # Node 26+ exige libatomic1 (Debian 12 default não tem).
    if ! dpkg -l libatomic1 >/dev/null 2>&1; then
      apt-get update -qq
      apt-get install -y libatomic1
    fi
    if [ ! -d /opt/node-v$NODE_VERSION-linux-x64 ]; then
      cd /tmp
      curl -fsSL \"https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.xz\" -o node.tar.xz
      tar -xJf node.tar.xz -C /opt
      rm node.tar.xz
    fi
    ln -sf /opt/node-v$NODE_VERSION-linux-x64/bin/node /usr/local/bin/node
    ln -sf /opt/node-v$NODE_VERSION-linux-x64/bin/npm /usr/local/bin/npm
    /usr/local/bin/node --version
  '"

echo "==> 4/5 — Instala Cloud SQL Auth Proxy $CSP_VERSION"
gcloud compute ssh \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  "$VM" \
  --command "sudo bash -lc '
    set -euo pipefail
    if [ ! -x /usr/local/bin/cloud-sql-proxy ]; then
      curl -fsSL \"https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/$CSP_VERSION/cloud-sql-proxy.linux.amd64\" -o /tmp/cloud-sql-proxy
      install -m 0755 /tmp/cloud-sql-proxy /usr/local/bin/cloud-sql-proxy
      rm /tmp/cloud-sql-proxy
    fi
    /usr/local/bin/cloud-sql-proxy --version
  '"

echo "==> 5/5 — Instala systemd units + Nginx vhost"
gcloud compute ssh \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  "$VM" \
  --command "sudo bash -lc '
    set -euo pipefail
    install -m 0644 /tmp/devportal-next-setup/devportal-next.service /etc/systemd/system/
    install -m 0644 /tmp/devportal-next-setup/cloud-sql-proxy.service /etc/systemd/system/
    install -m 0644 /tmp/devportal-next-setup/devportal-next.conf /etc/nginx/sites-available/
    ln -sf /etc/nginx/sites-available/devportal-next.conf /etc/nginx/sites-enabled/devportal-next.conf
    systemctl daemon-reload
    # Nginx pode ser gerenciado por supervisord (caso HML herdado do Drupal) OU
    # systemd. Validar config primeiro, depois reload via gerenciador correto.
    # \" para escapar double quotes dentro do --command "..." outer.
    nginx -t
    if command -v supervisorctl >/dev/null 2>&1 && supervisorctl status nginx 2>/dev/null | grep -q RUNNING; then
      echo \"Nginx sob supervisord — restart via supervisorctl\"
      supervisorctl restart nginx
    elif systemctl is-active --quiet nginx; then
      echo \"Nginx sob systemd — reload via systemctl\"
      systemctl reload nginx
    else
      echo \"AVISO: Nginx nao esta sob supervisord nem systemd ativo.\" >&2
      echo \"Reload manual necessario apos confirmar quem esta gerenciando.\" >&2
      exit 1
    fi
    rm -rf /tmp/devportal-next-setup
    echo
    echo \"=== SETUP COMPLETO ===\"
    echo \"PRÓXIMOS PASSOS:\"
    echo \"  1. Popular /etc/devportal-next/env (template em deploy/README.md)\"
    echo \"     sudo chmod 600 /etc/devportal-next/env\"
    echo \"     sudo chown appuser:appuser /etc/devportal-next/env\"
    echo \"  2. Habilitar Cloud SQL Proxy:\"
    echo \"     sudo systemctl enable --now cloud-sql-proxy\"
    echo \"  3. Validar Cloud SQL connection:\"
    echo \"     curl -sI http://127.0.0.1:3306 # esperado: erro mas conecta\"
    echo \"  4. Rodar deploy.sh (envia .next/standalone para VM + restart Node)\"
  '"

echo
echo "✅ Setup one-time da VM completo."
echo "Próximo: criar /etc/devportal-next/env com secrets (ver deploy/README.md §Setup inicial)."
