import type { Metadata } from 'next'
import Link from 'next/link'
import { getPublishedContent } from '@/lib/content/store'
import { renderMarkdown } from '@/lib/markdown/render'
import { routePaths } from '@/lib/routePaths'

// Contato (/contact) — Server Component. Renderiza a página gerenciável
// (conteúdo Node-owned, type 'page', slug 'contact') quando publicada; senão,
// o placeholder estático honesto — o envio por formulário depende do SMTP
// oficial DASA, que ainda não está configurado. O Markdown da página passa por
// renderMarkdown (escape-first), então dangerouslySetInnerHTML é seguro por
// construção.

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Contato',
  description:
    'Fale com o time do Portal do Desenvolvedor DASA. Envio por formulário disponível após a configuração do SMTP oficial.',
}

export default async function ContactPage() {
  const page = await getPublishedContent('page', 'contact')

  return (
    <section className="page-stack">
      {page ? (
        <>
          <div className="page-heading">
            <span className="eyebrow">Fale conosco</span>
            <h1>{page.title}</h1>
            {page.summary ? <p>{page.summary}</p> : null}
          </div>
          <article
            className="content-prose"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(page.bodyMarkdown) }}
          />
        </>
      ) : (
        <>
          <div className="page-heading">
            <span className="eyebrow">Fale conosco</span>
            <h1>Contato</h1>
            <p>
              Precisa de ajuda com acesso a APIs, apps ou credenciais? Use os
              canais abaixo.
            </p>
          </div>

          <div className="status-panel warning" role="status">
            <strong>Formulário em configuração</strong>
            <p>
              O envio de mensagens pelo portal será habilitado quando o SMTP
              oficial da DASA estiver configurado (Phase 5 / Q-ARCH-02). Até lá,
              fale com o time responsável pela sua integração.
            </p>
          </div>
        </>
      )}

      <div className="status-panel" role="status">
        <strong>Dúvidas comuns</strong>
        <p>
          Muitas perguntas já estão respondidas na nossa página de{' '}
          <Link className="inline-link" href={routePaths.faq}>
            perguntas frequentes
          </Link>
          .
        </p>
      </div>
    </section>
  )
}
