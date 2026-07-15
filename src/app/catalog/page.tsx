import type { Metadata } from 'next'
import Link from 'next/link'
import {
  catalogProducts,
  type CatalogProduct,
} from '@/lib/catalogProducts'
import { routePaths } from '@/lib/routePaths'
import {
  ArrowRightIcon,
  CalendarIcon,
  CheckIcon,
  ResultsIcon,
} from '@/components/icons'

export const metadata: Metadata = {
  title: 'Catálogo de Produtos',
  description:
    'Catálogo de produtos do Portal do Desenvolvedor DASA — busque, filtre e entenda os products disponíveis.',
}

function ProductGlyph({ icon }: { icon: CatalogProduct['icon'] }) {
  return icon === 'calendar' ? <CalendarIcon size={22} /> : <ResultsIcon size={22} />
}

function ProductCard({ product }: { product: CatalogProduct }) {
  const isActive = product.status === 'active'

  return (
    <article className="product-card">
      <div className="product-card-top">
        <span className="product-card-glyph" aria-hidden="true">
          <ProductGlyph icon={product.icon} />
        </span>
        <span
          className={`product-badge ${isActive ? 'is-active' : 'is-inactive'}`}
        >
          {isActive ? 'Ativo' : 'Não contratado'}
        </span>
      </div>

      <h2 className="product-card-title">{product.name}</h2>
      <p className="product-card-desc">{product.description}</p>

      <div className="product-card-tags" aria-label="Tags do produto">
        {product.tags.map((tag) => (
          <span className="product-tag" key={tag}>
            {tag}
          </span>
        ))}
      </div>

      <div className="product-card-meta">
        <span className="product-card-apis">
          <strong>{product.apisIncluded}</strong> APIs incluídas
        </span>
        <Link
          className="product-card-link"
          href={routePaths.apis}
          aria-label={`Ver produto ${product.name}`}
        >
          Ver produto
          <ArrowRightIcon size={16} />
        </Link>
      </div>

      {isActive ? (
        <button type="button" className="product-cta is-done" disabled>
          <CheckIcon size={16} />
          Credenciais ativadas
        </button>
      ) : (
        <Link
          className="product-cta is-contact"
          href={routePaths.contact}
          aria-label={`Entrar em contato sobre ${product.name}`}
        >
          Entrar em contato
        </Link>
      )}
    </article>
  )
}

export default function CatalogPage() {
  return (
    <section className="catalog-page">
      <header className="catalog-page-head">
        <h1>Catálogo de Produtos</h1>
        <p>
          Página operacional dedicada para buscar, filtrar e entender products
          sem transformar o dashboard em lista técnica.
        </p>
      </header>

      <div className="product-grid">
        {catalogProducts.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  )
}
