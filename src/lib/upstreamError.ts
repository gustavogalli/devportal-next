// Helper compartilhado para extrair status HTTP de erros gaxios / fetch.
// Wave 6.1 review MED-ARCH-01: era duplicado em route handlers.

export function extractUpstreamStatus(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined
  const candidate = (err as { response?: { status?: unknown } }).response
  if (typeof candidate !== 'object' || candidate === null) return undefined
  const status = (candidate as { status?: unknown }).status
  return typeof status === 'number' ? status : undefined
}
