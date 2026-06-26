import type { Metadata } from 'next'
import Link from 'next/link'
import { listPublishedContent } from '@/lib/content/store'
import { routePaths } from '@/lib/routePaths'

// Blog (/blog) — lista os posts PUBLICADOS do conteúdo gerenciável (store
// Node-owned). Substitui o placeholder; o conteúdo é criado/editado no admin.
// Server Component: lê o store diretamente (conteúdo é local, sem hop HTTP).

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Blog',
  description: 'Novidades, notas de versão e anúncios do Portal do Desenvolvedor DASA.',
}

function formatDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR')
}

export default async function BlogPage() {
  const posts = await listPublishedContent('post')

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Novidades</span>
        <h1>Blog</h1>
        <p>
          Anúncios, notas de versão e novidades das APIs do Portal do Desenvolvedor
          DASA.
        </p>
      </div>

      {posts.length === 0 ? (
        <div className="status-panel" role="status">
          <strong>Nenhum post publicado ainda</strong>
          <p>
            Em breve, novidades e notas de versão. Enquanto isso, explore as APIs
            disponíveis no catálogo.
          </p>
          <Link className="button primary" href={routePaths.apis}>
            Ver catálogo de APIs
          </Link>
        </div>
      ) : (
        <div className="catalog-grid">
          {posts.map((post) => (
            <article className="api-card" key={post.id}>
              <h2>{post.title}</h2>
              {post.summary ? <p>{post.summary}</p> : null}
              <dl className="api-card-meta">
                <dt>Publicado em</dt>
                <dd>{formatDate(post.publishedAt) || '—'}</dd>
              </dl>
              <Link
                className="inline-link"
                href={`${routePaths.blog}/${encodeURIComponent(post.slug)}`}
              >
                Ler post →
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
