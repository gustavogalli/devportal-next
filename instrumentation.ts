// Next.js 16 instrumentation hook — roda UMA vez no startup do server (não
// por request). Local certo para fail-fast validation de env vars antes de
// servir o primeiro request. Doc: `node_modules/next/dist/docs/01-app/02-guides/instrumentation.md`.
//
// Sem isto, `getEnv()` valida lazy no primeiro request — descobrir env
// quebrado em produção só na primeira chamada do usuário é tarde.

export async function register(): Promise<void> {
  // Só validar env quando rodando em servidor Node (não em build/edge).
  if (process.env.NEXT_RUNTIME !== 'nodejs') return

  // Em produção, qualquer env missing deve derrubar o startup (Cloud Run
  // reinicia + log estruturado). Em dev, getEnv() é mais permissivo (defaults).
  const { getEnv } = await import('./src/lib/env')
  try {
    getEnv()
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[instrumentation] env validation failed:', message)
    // Em prod, NÃO chamamos process.exit(1) — Cloud Run e o orchestrator
    // do Next preferem que a request falhe (500) do que um startup loop.
    // O log estruturado acima já dispara alerta no Cloud Logging.
    if (process.env.NODE_ENV === 'production') throw err
  }
}
