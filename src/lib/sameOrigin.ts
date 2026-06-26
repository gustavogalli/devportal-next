// Checagem CSRF same-origin compartilhada entre o proxy (rotas mutantes
// `/api/portal/*`) e os route handlers de auth mutantes (ex.: logout).
//
// Estratégia (mesma do Next.js para Server Actions): browsers modernos enviam
// `Origin` em métodos mutantes; quando ausente, cai para `Referer`; ausência de
// ambos → bloqueia. Compara host + porta efetiva (default 443/80) em tempo
// constante. `Sec-Fetch-Site: cross-site` é sinal explícito e bloqueia antes.
//
// Funções puras (só `URL` + operações de string) — seguras no runtime edge e
// nodejs; operam sobre um `Request` padrão (o `NextRequest` é um `Request`).

// Comparação constant-time entre strings — mitiga timing oracle no Origin check.
function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return mismatch === 0
}

// Host + porta efetiva (default por scheme). `null` se inválido.
function hostPort(
  value: string,
  defaultScheme?: string,
): { host: string; port: string } | null {
  try {
    const url = defaultScheme ? new URL(`${defaultScheme}//${value}`) : new URL(value)
    const host = url.hostname.toLowerCase()
    if (host === '') return null
    const port = url.port !== '' ? url.port : url.protocol === 'https:' ? '443' : '80'
    return { host, port }
  } catch {
    return null
  }
}

// Compara a origem (Origin OU Referer) com o Host da requisição por host+porta.
function originMatchesHost(originOrReferer: string, request: Request): boolean {
  const scheme = (() => {
    // Atrás do Nginx o Node fala HTTP (127.0.0.1:3000), então `request.url`
    // resolve `http:` → porta efetiva 80, enquanto o `Origin` do browser é
    // `https://host` (porta 443) → mismatch → 403 em TODA mutação same-origin.
    // Por isso preferimos o `x-forwarded-proto` que o Nginx injeta (mesma
    // técnica de `bffClient`/`responseHeaders.requestIsSecure`).
    const fwd = request.headers.get('x-forwarded-proto')
    const first = fwd?.split(',')[0]?.trim().toLowerCase()
    if (first === 'https' || first === 'http') return `${first}:`
    try {
      return new URL(request.url).protocol
    } catch {
      return 'https:'
    }
  })()
  const hostHeader = request.headers.get('host')
  if (!hostHeader) return false
  const reqSide = hostPort(hostHeader, scheme)
  const originSide = hostPort(originOrReferer)
  if (!reqSide || !originSide) return false
  return constantTimeEquals(originSide.host, reqSide.host) && originSide.port === reqSide.port
}

/** `Sec-Fetch-Site: cross-site` — navegação cross-site explícita. */
export function isCrossSite(request: Request): boolean {
  return (request.headers.get('sec-fetch-site') ?? '').toLowerCase() === 'cross-site'
}

/**
 * Same-origin: prefere `Origin`; se ausente, cai para `Referer`. Origin **e**
 * Referer ausentes → `false` (browsers modernos enviam Origin em métodos
 * mutantes).
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (origin) return originMatchesHost(origin, request)
  const referer = request.headers.get('referer')
  if (referer) return originMatchesHost(referer, request)
  return false
}
