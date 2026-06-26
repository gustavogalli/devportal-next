import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPublishedContent } from '@/lib/content/store'
import { renderMarkdown } from '@/lib/markdown/render'
import { routePaths } from '@/lib/routePaths'

// Detalhe do documento (/docs/[slug]) — renderiza o Markdown do documento
// publicado (type 'doc'). O HTML vem de renderMarkdown, que escapa toda a
// entrada e só emite tags seguras, então dangerouslySetInnerHTML aqui é seguro
// por construção (sem HTML arbitrário).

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
  if (!isValidContentSlug(slug)) return { title: 'Documento não encontrado' }
  const doc = await getPublishedContent('doc', slug)
  return { title: doc ? doc.title : 'Documento não encontrado' }
}

export default async function DocPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  if (!isValidContentSlug(slug)) notFound()

  const doc = await getPublishedContent('doc', slug)
  if (!doc) notFound()

  const html = renderMarkdown(doc.bodyMarkdown)

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Documentação</span>
        <h1>{doc.title}</h1>
        {doc.publishedAt ? (
          <p>
            Atualizado em <time dateTime={doc.publishedAt}>{formatDate(doc.publishedAt)}</time>
          </p>
        ) : null}
      </div>

      <article className="content-prose" dangerouslySetInnerHTML={{ __html: html }} />

      <div className="button-row">
        <Link className="inline-link" href={routePaths.docs}>
          ← Voltar à documentação
        </Link>
      </div>
    </section>
  )
}
