import PageSkeleton from './PageSkeleton'

// Fallback do <Suspense> que envolve o shell auth-aware no root layout.
//
// O root layout voltou a ser síncrono: <html>/<head>/<body> + este fallback
// formam o "static shell" do Next 16, enviado no primeiro byte (antes de auth()
// resolver no servidor). O browser pinta esta moldura neutra e já baixa
// CSS/fontes enquanto a sessão é resolvida; quando o AuthAwareShell termina, o
// React troca este fallback pelo shell real (com a página dentro).
//
// Propositalmente NÃO recebe nem renderiza {children}: a página monta dentro do
// shell real, não aqui (renderizá-la no fallback causaria render duplo e a
// suspenderia). Também não revela estado de autenticação — a sessão ainda não
// existe neste ponto. Server Component puro; a animação vem do CSS (.skeleton-*).
export default function AppShellFallback() {
  return (
    <div className="site-shell app-shell-fallback">
      <div className="app-shell-fallback-bar" aria-hidden="true">
        <span className="skeleton-line app-shell-fallback-brand" />
      </div>
      {/* sem id="main-content": é o alvo de acessibilidade do conteúdo real
          (AuthAwareShell), e este fallback é transitório — evita id duplicado. */}
      <main className="page-frame">
        <PageSkeleton />
      </main>
    </div>
  )
}
