import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPublishedContent } from '@/lib/content/store'
import { renderMarkdown } from '@/lib/markdown/render'
import { routePaths } from '@/lib/routePaths'

// Detalhe do post (/blog/[slug]) — renderiza o Markdown do post publicado. O HTML
// vem de renderMarkdown, que escapa toda a entrada e só emite tags seguras, então
// dangerouslySetInnerHTML aqui é seguro por construção (sem HTML arbitrário).

export const dynamic = 'force-dynamic'

const SLUG_PATTERN = /^[a-z0-9-]{1,191}$/
function isValidContentSlug(value: string): boolean {
  return SLUG_PATTERN.test(value)
}

function formatDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR')
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  if (!isValidContentSlug(slug)) return { title: 'Post não encontrado' }
  const post = await getPublishedContent('post', slug)
  return { title: post ? post.title : 'Post não encontrado' }
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  if (!isValidContentSlug(slug)) notFound()

  const post = await getPublishedContent('post', slug)
  if (!post) notFound()

  const html = renderMarkdown(post.bodyMarkdown)

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Blog</span>
        <h1>{post.title}</h1>
        {post.publishedAt ? (
          <p>
            Publicado em <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
          </p>
        ) : null}
      </div>

      <article className="content-prose" dangerouslySetInnerHTML={{ __html: html }} />

      <div className="button-row">
        <Link className="inline-link" href={routePaths.blog}>
          ← Voltar ao blog
        </Link>
      </div>
    </section>
  )
}
