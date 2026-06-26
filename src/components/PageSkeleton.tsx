// Skeleton de carregamento por segmento. Usado pelos loading.tsx das rotas com
// fetch externo (Apigee/BFF) ou store, dando feedback visual imediato durante a
// navegação client-side em vez do fallback genérico do root loading.tsx. É um
// Server Component puro (sem estado); a animação fica no CSS (.skeleton-*).

export default function PageSkeleton({ label = 'Carregando…' }: { label?: string }) {
  return (
    <section
      className="page-stack page-skeleton"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="page-heading">
        <span className="skeleton-line skeleton-eyebrow" aria-hidden="true" />
        <span className="skeleton-line skeleton-title" aria-hidden="true" />
        <span className="skeleton-line skeleton-text" aria-hidden="true" />
      </div>
      <div className="skeleton-grid" aria-hidden="true">
        <div className="skeleton-card" />
        <div className="skeleton-card" />
        <div className="skeleton-card" />
      </div>
      <span className="sr-only">{label}</span>
    </section>
  )
}
