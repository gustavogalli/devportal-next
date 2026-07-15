import DasaLogoMark from '@/components/DasaLogoMark'

// Rodapé das telas internas (logadas) — novo design "Dasa for Developers".
// Server Component. O monograma reusa o DasaLogoMark placeholder (trocar pelo
// SVG oficial da marca quando o designer fornecer).

export default function InternalFooter() {
  const year = new Date().getFullYear()

  return (
    <footer className="internal-footer" role="contentinfo">
      <div className="internal-footer-brand">
        <div className="internal-footer-logo">
          <span aria-hidden="true">
            <DasaLogoMark size={20} />
          </span>
          <strong>Dasa for Developers</strong>
        </div>
        <p>
          Plataforma de APIs de saúde da Dasa. Ecossistema completo para
          integração de sistemas hospitalares, laboratórios e aplicações de
          saúde.
        </p>
      </div>

      <div className="internal-footer-meta">
        <span className="internal-footer-solution">
          Uma solução
          <span aria-hidden="true">
            <DasaLogoMark size={18} />
          </span>
        </span>
        <span className="internal-footer-copy">
          Dasa © {year}. Todos os direitos reservados.
        </span>
      </div>
    </footer>
  )
}
