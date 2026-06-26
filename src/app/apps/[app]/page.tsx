import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bffJson, BffApiError } from '@/lib/bffClient'
import type { App, AppCredential } from '@/lib/appsService'
import { isValidAppPath } from '@/lib/validators'
import { routePaths } from '@/lib/routePaths'
import { AppDeleteButton, CredentialCreateButton } from '@/components/AppActions'
import { AppEditForm } from '@/components/AppEditForm'
import { CredentialRevokeButton } from '@/components/CredentialRevokeButton'

export const metadata: Metadata = {
  title: 'Detalhes do app',
  description: 'Detalhe da aplicação e suas credenciais no Portal do Desenvolvedor DASA.',
}

// Phase 3 Wave 12 batch 3 entregue 2026-06-19 — App detail (/apps/[app]).
// Async Server Component → bffJson('/api/portal/apps/<app>', { allowUnauthenticated }).
// Detalhe da aplicação + lista de credenciais.
//
// Defesas portadas dos reviews adversariais anteriores:
// - isValidAppPath defense-in-depth (Wave 12.4): valida o param antes de usar →
//   notFound() (o BFF também valida, mas não confiamos só nele).
// - CRED-STATUS-CASE (Wave 12.4): credencial está ativa a menos que
//   status.toLowerCase() === 'revoked' (Apigee retorna 'REVOKED' em alguns paths).
//
// Editar (name/callback), Excluir e Revogar credencial são mutações client
// (PUT/DELETE/POST) com CSRF same-origin + cookie XSRF.

export const dynamic = 'force-dynamic'

function isRevoked(status: string | undefined): boolean {
  return (status ?? '').toLowerCase() === 'revoked'
}

// expiresAt é um inteiro de segundos Unix (ou null = nunca). Formata como data
// ISO curta para exibição; null/0 → "sem expiração".
function formatExpiry(expiresAt: number | null): string {
  if (!expiresAt) return 'sem expiração'
  return new Date(expiresAt * 1000).toISOString().slice(0, 10)
}

function DetailHeading({ title }: { title: string }) {
  return (
    <div className="page-heading">
      <span className="eyebrow">Workspace · App</span>
      <h1>{title}</h1>
    </div>
  )
}

function CredentialCard({ appPath, credential }: { appPath: string; credential: AppCredential }) {
  const revoked = isRevoked(credential.status)
  return (
    <article className="api-card">
      <h2>{credential.consumerKey || 'Sem consumer key'}</h2>

      <div className="tag-row" aria-label={`Status da credencial ${credential.consumerKey}`}>
        <span className="tag">{revoked ? 'Revogada' : credential.status || 'ativa'}</span>
      </div>

      <dl className="api-card-meta">
        <dt>Secret</dt>
        <dd>{credential.consumerSecretAvailable ? 'disponível' : 'indisponível'}</dd>
        <dt>Expira em</dt>
        <dd>{formatExpiry(credential.expiresAt)}</dd>
        <dt>Products</dt>
        <dd>
          {credential.apiProducts.length > 0
            ? credential.apiProducts.join(', ')
            : 'Nenhum'}
        </dd>
      </dl>

      <div className="button-row">
        {/* CRED-STATUS-CASE: só credencial ATIVA mostra "Revogar". */}
        {!revoked && (
          <CredentialRevokeButton app={appPath} consumerKey={credential.consumerKey} />
        )}
      </div>
    </article>
  )
}

export default async function AppDetailPage({
  params,
}: {
  params: Promise<{ app: string }>
}) {
  const { app } = await params

  // Defense-in-depth: valida o identificador antes de qualquer uso.
  if (!isValidAppPath(app)) notFound()

  let data: App | null = null
  try {
    data = await bffJson<App | null>(
      `/api/portal/apps/${encodeURIComponent(app)}`,
      { allowUnauthenticated: true },
    )
  } catch (err) {
    if (err instanceof BffApiError && err.status === 404) notFound()
    return (
      <section className="page-stack">
        <DetailHeading title={app} />
        <div className="status-panel danger" role="status">
          <strong>App indisponível</strong>
          <p>
            Não foi possível carregar este app agora. Tente novamente em
            instantes.
          </p>
          <Link className="inline-link" href={routePaths.apps}>
            ← Voltar para apps
          </Link>
        </div>
      </section>
    )
  }

  if (!data) {
    return (
      <section className="page-stack">
        <DetailHeading title={app} />
        <div className="status-panel" role="status">
          <strong>Entre para ver o app</strong>
          <p>Faça login para ver os detalhes e as credenciais desta aplicação.</p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Workspace · App</span>
        <h1>{data.name || data.id || 'App sem nome'}</h1>
      </div>

      <article className="api-card">
        <dl className="api-card-meta">
          <dt>Status</dt>
          <dd>{data.status || '—'}</dd>
          <dt>Callback URL</dt>
          <dd>{data.callbackUrl || '—'}</dd>
          <dt>Criado em</dt>
          <dd>{data.createdAt || '—'}</dd>
          <dt>Atualizado em</dt>
          <dd>{data.lastModifiedAt || '—'}</dd>
        </dl>
        <div className="button-row">
          <AppEditForm
            appPath={app}
            name={data.name || data.id || ''}
            callbackUrl={data.callbackUrl}
          />
          <AppDeleteButton appPath={app} />
          <Link className="inline-link" href={routePaths.apps}>
            ← Voltar para apps
          </Link>
        </div>
      </article>

      <div className="page-heading">
        <h2>Credenciais</h2>
      </div>

      <CredentialCreateButton appPath={app} />

      {data.credentials.length === 0 ? (
        <div className="status-panel warning" role="status">
          <strong>Sem credenciais</strong>
          <p>Esta aplicação ainda não tem credenciais geradas.</p>
        </div>
      ) : (
        <div className="catalog-grid">
          {data.credentials.map((credential, index) => (
            <CredentialCard
              // consumerKey pode vir vazio do Apigee — fallback p/ índice evita
              // colisão de key do React (reconciliação trocada entre cards).
              key={credential.consumerKey || `cred-${index}`}
              appPath={app}
              credential={credential}
            />
          ))}
        </div>
      )}
    </section>
  )
}
