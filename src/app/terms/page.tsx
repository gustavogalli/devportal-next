import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Termos',
  description: 'Termos de uso do Portal do Desenvolvedor DASA.',
}

// Placeholder — o item "Termos" da sidebar interna aponta para cá. Conteúdo
// definitivo (termos de uso / política) será publicado via CMS de conteúdo.

export default function TermsPage() {
  return (
    <section className="page-stack">
      <div className="page-heading">
        <span className="eyebrow">Legal</span>
        <h1>Termos de uso</h1>
        <p>
          Condições de uso do Portal do Desenvolvedor DASA e das APIs
          disponibilizadas.
        </p>
      </div>

      <div className="status-panel" role="status">
        <strong>Conteúdo em preparação</strong>
        <p>
          Os termos de uso completos serão publicados em breve. Em caso de
          dúvidas, entre em contato com o time do portal.
        </p>
      </div>
    </section>
  )
}
