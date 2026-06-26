import type { Metadata } from 'next'
import Link from 'next/link'
import { listPublishedContent } from '@/lib/content/store'
import { routePaths } from '@/lib/routePaths'

// Documentação do portal (/docs). Combina o onboarding estático (o que é o
// portal, como começar) com os documentos PUBLICADOS do conteúdo gerenciável
// (store Node-owned), criados/editados no admin. Server Component: lê o store
// direto (conteúdo é local, sem hop HTTP). Os documentos abrem em /docs/[slug].

export const dynamic = 'force-dynamic'

// Título curto: o template do root layout ('%s — Portal do Desenvolvedor DASA')
// aplica o sufixo da marca. Manter o sufixo aqui produzia duplo sufixo
// ('Documentação — … — …') — um `title` string sempre recebe o template do pai.
export const metadata: Metadata = {
  title: 'Documentação',
  description: 'Como usar o Portal do Desenvolvedor DASA: catálogo de APIs, sandbox e aplicações.',
}

export default async function DocsPage() {
  const docs = await listPublishedContent('doc')

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Documentação</span>
        <h1>Portal do Desenvolvedor DASA</h1>
        <p>Descubra as APIs DASA, teste no sandbox e gerencie suas aplicações e credenciais.</p>
      </div>

      <article className="status-panel">
        <strong>Como começar</strong>
        <ol className="docs-steps">
          <li>
            Explore o <Link className="inline-link" href={routePaths.apis}>catálogo de APIs</Link> e abra o detalhe de uma API.
          </li>
          <li>
            Veja os <Link className="inline-link" href={routePaths.products}>API Products</Link> aos quais você tem acesso.
          </li>
          <li>
            Crie uma <Link className="inline-link" href={routePaths.apps}>aplicação</Link> e gere uma credencial (consumer key/secret).
          </li>
          <li>Use a credencial para chamar as APIs; teste as operações no sandbox de cada API.</li>
        </ol>
      </article>

      <article className="status-panel">
        <strong>Recursos</strong>
        <dl className="api-card-meta">
          <dt>Catálogo</dt>
          <dd>Lista de APIs publicadas com spec OpenAPI, operações e sandbox de try-it.</dd>
          <dt>Aplicações</dt>
          <dd>Suas apps registradas e as credenciais associadas (com TTL).</dd>
          <dt>Perfil</dt>
          <dd>Seus dados de developer e o acesso de parceiro, em <Link className="inline-link" href={routePaths.profile}>perfil</Link>.</dd>
        </dl>
      </article>

      {docs.length > 0 ? (
        <div className="page-stack">
          <h2>Guias e referências</h2>
          <div className="catalog-grid">
            {docs.map((doc) => (
              <article className="api-card" key={doc.id}>
                <h3>{doc.title}</h3>
                {doc.summary ? <p>{doc.summary}</p> : null}
                <Link
                  className="inline-link"
                  href={`${routePaths.docs}/${encodeURIComponent(doc.slug)}`}
                >
                  Abrir documento →
                </Link>
              </article>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}
