import type { Metadata } from 'next'
import Link from 'next/link'
import { listPublishedContent } from '@/lib/content/store'
import { renderMarkdown } from '@/lib/markdown/render'
import { routePaths } from '@/lib/routePaths'

// Perguntas frequentes (/faq) — Server Component. Renderiza as perguntas
// PUBLICADAS do conteúdo gerenciável (store Node-owned, type 'faq'): cada item
// é uma pergunta (título) + resposta em Markdown (renderizada com escape, seguro
// por construção). Sem nenhuma publicada, cai no conjunto curado estático para
// não regredir a página. Cada pergunta é um <article> com h2 + resposta, para
// navegação por landmarks/headings.

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Perguntas frequentes',
  description:
    'Dúvidas comuns sobre acesso a APIs, apps e credenciais, sandbox e controle de acesso por parceiro no Portal do Desenvolvedor DASA.',
}

type StaticFaq = { question: string; answer: React.ReactNode }

const staticFaqs: StaticFaq[] = [
  {
    question: 'Como solicito acesso a uma API?',
    answer: (
      <p>
        Explore o{' '}
        <Link className="inline-link" href={routePaths.apis}>
          catálogo de APIs
        </Link>{' '}
        e entre com sua conta. O acesso aos products é liberado conforme o
        controle por parceiro (domínio/grupo) definido pela DASA.
      </p>
    ),
  },
  {
    question: 'Como crio um app e gero credenciais?',
    answer: (
      <p>
        Após entrar, vá em <strong>Apps</strong>, crie um app e gere as consumer
        keys. A rotação e a revogação de credenciais são protegidas por CSRF no
        BFF.
      </p>
    ),
  },
  {
    question: 'O que é o sandbox?',
    answer: (
      <p>
        É o ambiente de teste de endpoints a partir da spec OpenAPI da API, com
        guarda SSRF e allowlist <code>.dasa.com.br</code>. O navegador nunca fala
        direto com o Apigee — o BFF intermedeia.
      </p>
    ),
  },
  {
    question: 'Por que não vejo todos os products no catálogo?',
    answer: (
      <p>
        O catálogo aplica o controle de acesso por parceiro: você vê apenas os
        API products liberados para o seu domínio/grupo. Se faltar algo,
        verifique com o time responsável pela sua integração.
      </p>
    ),
  },
  {
    question: 'Esqueci minha senha. E agora?',
    answer: (
      <p>
        Use a página de{' '}
        <Link className="inline-link" href={routePaths.forgotPassword}>
          recuperação de senha
        </Link>
        . Por segurança, a resposta é sempre genérica e não revela se a conta
        existe.
      </p>
    ),
  },
  {
    question: 'O portal substitui o Apigee?',
    answer: (
      <p>
        Não. O Apigee continua sendo o runtime das APIs. O Portal (Next.js + Node
        BFF) cuida de discovery, catálogo, apps/credenciais e sandbox sobre o
        Apigee HML.
      </p>
    ),
  },
]

export default async function FaqPage() {
  const published = await listPublishedContent('faq')

  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Ajuda</span>
        <h1>Perguntas frequentes</h1>
        <p>
          Respostas rápidas sobre acesso a APIs, apps e credenciais, sandbox e
          o controle de acesso por parceiro.
        </p>
      </div>

      <div className="feature-strip">
        {published.length > 0
          ? published.map((faq) => (
              <article className="feature-card" key={faq.id}>
                <h2>{faq.title}</h2>
                {/* Resposta vem do Markdown gerenciável; renderMarkdown escapa
                    a entrada e só emite tags seguras — seguro por construção. */}
                <div
                  className="content-prose"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(faq.bodyMarkdown) }}
                />
              </article>
            ))
          : staticFaqs.map((faq) => (
              <article className="feature-card" key={faq.question}>
                <h2>{faq.question}</h2>
                {faq.answer}
              </article>
            ))}
      </div>

      <div className="status-panel" role="status">
        <strong>Não encontrou o que precisava?</strong>
        <p>
          Fale com a gente pela página de{' '}
          <Link className="inline-link" href={routePaths.contact}>
            contato
          </Link>
          .
        </p>
      </div>
    </section>
  )
}
