import type { Metadata } from 'next'
import Link from 'next/link'
import { bffJson } from '@/lib/bffClient'
import type { ProductsResponse } from '@/lib/productsService'
import { routePaths } from '@/lib/routePaths'

export const metadata: Metadata = {
  title: 'API Products',
  description: 'API Products liberados para o seu acesso no Portal do Desenvolvedor DASA.',
}

// Phase 3 Wave 12 batch 3 entregue 2026-06-19 — Products (/products).
// Async Server Component → bffJson('/api/portal/products', { allowUnauthenticated }).
// API Products self-service liberados para o parceiro (filtro por domínio/grupo
// no BFF). Lista em cards — sem inventar campos que o contrato não dá.
//
// Defesas portadas dos reviews adversariais anteriores:
// - ARIA-AMBIGUITY (Wave 12.4): o badge de acesso de cada product usa aria-label
//   escopado por product.id — labels idênticos violariam WCAG 4.1.2.
// - ACCESS-POLICY-UNDEFINED (Wave 12.4): o banner só aparece com
//   `accessPolicy.enabled === false` — `undefined` é silenciado (sem inferir).

export const dynamic = 'force-dynamic'

function ProductsHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Catálogo</span>
      <h1>API Products</h1>
      <p>
        Products self-service do Apigee liberados para o domínio e o grupo da sua
        conta. Use-os ao registrar uma aplicação.
      </p>
    </div>
  )
}

export default async function ProductsPage() {
  let data: ProductsResponse | null = null
  try {
    data = await bffJson<ProductsResponse | null>('/api/portal/products', {
      allowUnauthenticated: true,
    })
  } catch {
    return (
      <section className="page-stack">
        <ProductsHeading />
        <div className="status-panel danger" role="status">
          <strong>Products indisponíveis</strong>
          <p>
            Não foi possível carregar os products agora. Tente novamente em
            instantes.
          </p>
        </div>
      </section>
    )
  }

  if (!data) {
    return (
      <section className="page-stack">
        <ProductsHeading />
        <div className="status-panel" role="status">
          <strong>Entre para ver os products</strong>
          <p>Faça login para ver os API Products liberados para sua conta.</p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  const { items, accessPolicy } = data
  // ACCESS-POLICY-UNDEFINED: somente `=== false` aciona o banner.
  const showBypassBanner = accessPolicy?.enabled === false

  return (
    <section className="page-stack">
      <ProductsHeading />

      {showBypassBanner && (
        <div className="status-panel warning" role="status">
          <strong>Filtro de acesso por parceiro desativado</strong>
          <p>
            O controle de acesso por parceiro está desativado — você está vendo
            todos os products self-service, sem filtro por domínio/grupo.
          </p>
        </div>
      )}

      {items.length === 0 ? (
        <div className="status-panel warning" role="status">
          <strong>Nenhum product</strong>
          <p>
            Confirme se o domínio/grupo da sua conta já possui products
            contratados liberados.
          </p>
        </div>
      ) : (
        <div className="catalog-grid">
          {items.map((product) => (
            <article className="api-card" key={product.id}>
              <h2>{product.label}</h2>
              <p>{product.description || 'Sem descrição publicada.'}</p>

              <div
                className="tag-row"
                aria-label={`Nível de acesso · ${product.id}`}
              >
                <span className="tag">{product.access}</span>
              </div>

              <dl className="api-card-meta">
                <dt>Ambiente</dt>
                <dd>{product.environment || '—'}</dd>
                <dt>Status</dt>
                <dd>{product.status || '—'}</dd>
                <dt>Aprovação</dt>
                <dd>{product.approvalType || '—'}</dd>
                <dt>APIs vinculadas</dt>
                <dd>
                  {product.linkedApis.length > 0
                    ? product.linkedApis.join(', ')
                    : 'Nenhuma'}
                </dd>
              </dl>

              <Link
                className="inline-link"
                href={`${routePaths.products}/${encodeURIComponent(product.id)}`}
                aria-label={`Ver detalhes do product ${product.id}`}
              >
                Ver detalhes →
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
