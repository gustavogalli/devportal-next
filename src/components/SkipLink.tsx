// Skip-link de acessibilidade (WCAG 2.4.1 — Bypass Blocks). F5.4.
//
// Primeiro elemento tabulável da página: ao dar Tab, quem navega por teclado
// pode pular a navegação repetida (header/sidebar) e ir direto ao conteúdo
// principal — o <main id="main-content"> renderizado pelo AuthAwareShell (tanto
// no shell autenticado quanto no público). É uma âncora pura (sem JS): funciona
// mesmo antes da hidratação. Fica fora da tela até receber foco — a aparência
// vem do CSS (.skip-link em globals.css), que só o revela no :focus.
export default function SkipLink() {
  return (
    <a href="#main-content" className="skip-link">
      Pular para o conteúdo
    </a>
  )
}
