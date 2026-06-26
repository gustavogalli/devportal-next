import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bffJson, BffApiError } from '@/lib/bffClient'
import type { CatalogItemDetail } from '@/lib/catalogService'
import { isValidSlug } from '@/lib/validators'
import { routePaths } from '@/lib/routePaths'
import { sanitizeHtml } from '@/lib/html/sanitize'
import { ApiSpecViewer } from '@/components/ApiSpecViewer'
import { SandboxConsole } from '@/components/SandboxConsole'

// Phase 3 Wave 12 batch 3 entregue 2026-06-19 — Catalog detail (/[slug]).
// Async Server Component → bffJson('/api/portal/catalog/slug/<slug>', { allowUnauthenticated }).
// Destrava o CTA "Ver detalhes" do /apis (antes desabilitado, precedente SANDBOX-404).
//
// Defesas portadas dos reviews adversariais anteriores:
// - SLUG-XSS-DEFENSE (Wave 12.3): valida o slug ANTES de qualquer uso → notFound().
// - O sandbox/try-it é um client component (SandboxConsole) que envia ao BFF
//   (POST /api/portal/catalog/{id}/sandbox), sem rota dedicada /[slug]/sandbox.
//
// Estados: slug inválido / não autenticado (null) / 404 (notFound) / erro / detalhe.

export const dynamic = 'force-dynamic'

function bffPath(slug: string): string {
  return `/api/portal/catalog/slug/${encodeURIComponent(slug)}`
}

function titleFromSlug(slug: string): string {
  const cleaned = slug.replace(/[-_/]+/g, ' ').trim()
  if (!cleaned) return 'Detalhe da API'
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase())
}

function DetailHeading({ title }: { title: string }) {
  return (
    <div className="page-heading">
      <span className="eyebrow">Catálogo · API</span>
      <h1>{title}</h1>
    </div>
  )
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  if (!isValidSlug(slug)) return { title: 'API não encontrada' }
  return { title: titleFromSlug(slug) }
}

export default async function CatalogDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params

  // SLUG-XSS-DEFENSE: valida antes de usar o slug em fetch/markup.
  if (!isValidSlug(slug)) notFound()

  let item: CatalogItemDetail | null = null
  try {
    item = await bffJson<CatalogItemDetail | null>(bffPath(slug), {
      allowUnauthenticated: true,
    })
  } catch (err) {
    // 404 do BFF (item inexistente OU sem acesso por contrato) → 404 do Next.
    if (err instanceof BffApiError && err.status === 404) notFound()
    return (
      <section className="page-stack">
        <DetailHeading title={titleFromSlug(slug)} />
        <div className="status-panel danger" role="status">
          <strong>Detalhe indisponível</strong>
          <p>
            Não foi possível carregar esta API agora. Tente novamente em
            instantes.
          </p>
          <Link className="inline-link" href={routePaths.apis}>
            ← Voltar ao catálogo
          </Link>
        </div>
      </section>
    )
  }

  if (!item) {
    // allowUnauthenticated → 401 vira null. Sessão ausente.
    return (
      <section className="page-stack">
        <DetailHeading title={titleFromSlug(slug)} />
        <div className="status-panel" role="status">
          <strong>Entre para ver o detalhe</strong>
          <p>Faça login para ver esta API e abrir o sandbox.</p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  // Descrição (HTML) gerenciada pelo admin do catálogo. Renderizada via
  // dangerouslySetInnerHTML SÓ após sanitizar (allowlist estrita de tags/atributos
  // + href validado) — defesa em profundidade contra XSS armazenado. Vazia → omite.
  const descriptionHtml = sanitizeHtml(item.bodyHtml ?? '')

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Catálogo · API</span>
        <h1>{item.title}</h1>
        <p>{item.summary || 'Sem resumo publicado.'}</p>
      </div>

      <article className="api-card">
        {item.categories.length > 0 && (
          <div className="tag-row" aria-label="Categorias">
            {item.categories.map((category) => (
              <span className="tag" key={category}>
                {category}
              </span>
            ))}
          </div>
        )}

        <dl className="api-card-meta">
          <dt>Products</dt>
          <dd>
            {item.apiProducts.length > 0
              ? item.apiProducts.join(', ')
              : 'Sem product publicado'}
          </dd>
          {item.version && (
            <>
              <dt>Versão</dt>
              <dd>{item.version}</dd>
            </>
          )}
          {item.openapi && (
            <>
              <dt>Formato</dt>
              <dd>OpenAPI {item.openapi}</dd>
            </>
          )}
          <dt>Atualizado em</dt>
          <dd>{item.updatedAt || 'Sem data'}</dd>
        </dl>

        <div className="button-row">
          <Link className="inline-link" href={routePaths.apis}>
            ← Voltar ao catálogo
          </Link>
        </div>
      </article>

      {descriptionHtml && (
        <article className="api-card">
          <h2>Descrição</h2>
          {/* HTML sanitizado por src/lib/html/sanitize.ts (allowlist estrita).
              dangerouslySetInnerHTML é seguro porque a entrada nunca é repassada
              crua — é re-emitida só com tags/atributos da allowlist. */}
          <div
            className="content-prose"
            dangerouslySetInnerHTML={{ __html: descriptionHtml }}
          />
        </article>
      )}

      {/* Viewer OpenAPI completo: spec navegável renderizada no servidor a partir
          do spec_meta — servidores, operações agrupadas por tag, parâmetros/corpo/
          respostas com schema ($ref resolvido) e exemplos, modelos e webhooks. */}
      <ApiSpecViewer
        operations={item.operations}
        servers={item.servers}
        tags={item.tags}
        schemas={item.schemas}
        webhooks={item.webhooks}
      />

      {/* Sandbox / try-it interativo. Carrega as operações da spec sob demanda e
          envia a requisição via POST /api/portal/catalog/{id}/sandbox (guarda
          SSRF + resolução de destino no backend). */}
      <SandboxConsole catalogId={item.id} />
    </section>
  )
}
