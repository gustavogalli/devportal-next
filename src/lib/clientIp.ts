// Extrai o IP do cliente a partir dos headers de proxy, para usar como chave de
// rate-limit/flood (NÃO para autorização).
//
// ⚠️ Segurança: o **primeiro** hop de `X-Forwarded-For` é o valor que o CLIENTE
// mandou — o Nginx faz `$proxy_add_x_forwarded_for`, que apenas ANEXA o IP real
// ao que o cliente enviou. Confiar no `XFF[0]` deixa o flood por IP ser
// contornado rotacionando o header (password spraying sem throttle).
//
// `X-Real-IP` é setado pelo Nginx a partir de `$remote_addr` e NÃO é
// sobrescrevível pelo cliente → é a fonte confiável. Com o módulo `realip` do
// Nginx (`set_real_ip_from` das faixas do GCP LB) `$remote_addr` passa a ser o
// IP real do cliente; sem ele, recai no IP do LB (granular o bastante para o
// universo pequeno de usuários do portal). Preferimos sempre `X-Real-IP`; o
// `XFF` fica só como fallback para ambientes sem Nginx (dev/test).
export function getClientIp(request: Request): string {
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return 'unknown'
}
