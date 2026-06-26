// Helper de mutação client-side para as rotas /api/portal/* e /api/internal.
// Fetch same-origin (o proxy valida CSRF por Origin===Host) + header XSRF do
// cookie double-submit (contrato já emitido pelo backend). Retorna um resultado
// uniforme { ok, status, data } sem lançar em erro de rede.

export type MutationResult<T = unknown> = { ok: boolean; status: number; data: T }

/** Lê o cookie XSRF-TOKEN e devolve o header de double-submit (vazio fora do browser). */
export function xsrfHeaders(): Record<string, string> {
  if (typeof document === 'undefined') return {}
  const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]+)/)
  return match?.[1] ? { 'X-XSRF-TOKEN': decodeURIComponent(match[1]) } : {}
}

async function send<T>(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<MutationResult<T>> {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...xsrfHeaders() },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const data = (await res.json().catch(() => ({}))) as T
  return { ok: res.ok, status: res.status, data }
}

export function postJson<T = unknown>(path: string, body?: unknown): Promise<MutationResult<T>> {
  return send<T>(path, 'POST', body ?? {})
}

export function putJson<T = unknown>(path: string, body?: unknown): Promise<MutationResult<T>> {
  return send<T>(path, 'PUT', body ?? {})
}

export function deleteJson<T = unknown>(path: string): Promise<MutationResult<T>> {
  return send<T>(path, 'DELETE')
}
