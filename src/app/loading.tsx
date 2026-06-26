export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        padding: '3rem 1.5rem',
        maxWidth: '48rem',
        margin: '0 auto',
        color: '#666',
        fontFamily: 'var(--font-geist-sans), system-ui, sans-serif',
      }}
    >
      Carregando…
    </div>
  )
}
