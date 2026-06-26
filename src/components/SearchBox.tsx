// Bloco 4 (busca avançada) — caixa de busca. Form GET nativo (action="/search")
// → navega para /search?q=… sem depender de JS de cliente (acessível,
// URL compartilhável, funciona pré-hidratação). Server Component puro.

export function SearchBox({ q }: { q: string }) {
  return (
    <form className="search-box" action="/search" method="get" role="search">
      <label htmlFor="search-q" className="sr-only">
        Buscar no portal
      </label>
      <input
        id="search-q"
        name="q"
        type="search"
        defaultValue={q}
        placeholder="Buscar APIs, documentação, FAQ…"
        className="search-input"
        autoComplete="off"
      />
      <button type="submit" className="button primary">
        Buscar
      </button>
    </form>
  )
}
