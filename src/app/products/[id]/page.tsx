import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bffJson } from '@/lib/bffClient'
import type { ProductsResponse } from '@/lib/productsService'
import { routePaths } from '@/lib/routePaths'

// Detalhe de um API Product (/products/[id]). Async Server Component que reusa a
// lista já filtrada por acesso (GET /api/portal/products) e localiza o product
// pelo id — assim o controle de acesso por parceiro vale também no detalhe (um
// product fora da liberação simplesmente não está na lista → notFound). Mostra
// os campos ricos que a lista não exibe (responsável, políticas, quotas, APIs).
//
// O id de rota já vem decodificado pelo App Router; valido antes de usá-lo em
// fetch/markup (defesa em camadas, mesmo precedente do detalhe de catálogo).

export const dynamic = 'force-dynamic'

const PRODUCT_ID_PATTERN = /^[A-Za-z0-9 ._-]{1,128}$/
function isValidProductId(value: string): boolean {
  return PRODUCT_ID_PATTERN.test(value)
}

function ProductHeading({
  title,
  subtitle,
}: {
  title: string
  subtitle?: string
}) {
  return (
    <div className="page-heading">
      <span className="eyebrow">Catálogo · API Product</span>
      <h1>{title}</h1>
      {subtitle ? <p>{subtitle}</p> : null}
    </div>
  )
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  if (!isValidProductId(id)) return { title: 'Product não encontrado' }
  return { title: `API Product · ${id}` }
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  // Valida o id antes de qualquer fetch/markup.
  if (!isValidProductId(id)) notFound()

  let data: ProductsResponse | null = null
  try {
    data = await bffJson<ProductsResponse | null>('/api/portal/products', {
      allowUnauthenticated: true,
    })
  } catch {
    return (
      <section className="page-stack">
        <ProductHeading title="Detalhe do product" />
        <div className="status-panel danger" role="status">
          <strong>Product indisponível</strong>
          <p>
            Não foi possível carregar este product agora. Tente novamente em
            instantes.
          </p>
          <Link className="inline-link" href={routePaths.products}>
            ← Voltar aos products
          </Link>
        </div>
      </section>
    )
  }

  if (!data) {
    // allowUnauthenticated → 401 vira null. Sessão ausente.
    return (
      <section className="page-stack">
        <ProductHeading title="Detalhe do product" />
        <div className="status-panel" role="status">
          <strong>Entre para ver o product</strong>
          <p>Faça login para ver os API Products liberados para sua conta.</p>
          <Link className="button primary" href={routePaths.signIn}>
            Entrar
          </Link>
        </div>
      </section>
    )
  }

  // O product precisa estar na lista liberada do parceiro; senão, 404 (não
  // existe OU não está liberado para esta conta — mesma resposta, sem oráculo).
  const product = data.items.find((p) => p.id === id)
  if (!product) notFound()

  return (
    <section className="page-stack">
      <ProductHeading
        title={product.label}
        subtitle={product.description || 'Sem descrição publicada.'}
      />

      <article className="api-card">
        <div className="tag-row" aria-label={`Nível de acesso · ${product.id}`}>
          <span className="tag">{product.access}</span>
        </div>

        <dl className="api-card-meta">
          <dt>Ambiente</dt>
          <dd>{product.environment || '—'}</dd>
          <dt>Status</dt>
          <dd>{product.status || '—'}</dd>
          <dt>Aprovação</dt>
          <dd>{product.approvalType || '—'}</dd>
          <dt>Responsável</dt>
          <dd>{product.owner || '—'}</dd>
          <dt>Atualizado em</dt>
          <dd>{product.updatedAt || '—'}</dd>
          <dt>APIs vinculadas</dt>
          <dd>
            {product.linkedApis.length > 0
              ? product.linkedApis.join(', ')
              : 'Nenhuma'}
          </dd>
          <dt>Políticas</dt>
          <dd>
            {product.policies.length > 0
              ? product.policies.join(', ')
              : 'Nenhuma'}
          </dd>
          <dt>Quotas</dt>
          <dd>
            {product.quotas.length > 0
              ? product.quotas.join(', ')
              : 'Sem limite publicado'}
          </dd>
        </dl>

        <div className="button-row">
          <Link className="button primary" href={routePaths.apps}>
            Criar uma aplicação com este product
          </Link>
          <Link className="inline-link" href={routePaths.products}>
            ← Voltar aos products
          </Link>
        </div>
      </article>
    </section>
  )
}
