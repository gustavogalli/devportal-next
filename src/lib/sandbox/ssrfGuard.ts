// SSRF guard para sandbox — port fiel de `isSandboxUrlAllowed` + `isPublicIp`
// do Drupal (ReactPortalController.php:2445-2573).
//
// Ordem de validação (idêntica ao Drupal):
//   1. scheme http(s) + host não-vazio  (Node: HTTPS-only — hardening sobre o
//      Drupal, que aceitava http; o sandbox HML só fala HTTPS).
//   2. bloqueia localhost / *.localhost / *.local / hosts sem ponto.
//   3. allowlist de hosts: `allowedHosts` do registry (exato) → patterns
//      (`*.dasa.com.br`, `*.googleapis.com`, `*.apigee.net`,
//      `*.apigee.googleapis.com`).
//   4. se o host é IP literal → exige IP público.
//   5. senão → resolve DNS (A + AAAA) e exige que TODOS os IPs sejam públicos
//      (anti DNS-rebinding — equivalente a gethostbynamel + dns_get_record).
//
// O retorno inclui `pinnedIps` (os IPs públicos resolvidos) para o chamador
// fazer DNS pinning na conexão real (fecha o TOCTOU rebinding — o `fetch`
// re-resolveria o DNS no connect). O resolver é injetável (`opts.lookup`) para
// testes determinísticos/offline.

import { isIP } from 'node:net'
import { promises as dns } from 'node:dns'

export const SANDBOX_ALLOWED_HOST_PATTERNS = [
  '*.dasa.com.br',
  '*.googleapis.com',
  '*.apigee.net',
  '*.apigee.googleapis.com',
]

export type DnsLookup = (hostname: string) => Promise<string[]>

export type SandboxUrlOptions = {
  /** Hosts liberados pelo registry/spec (servers declarados) — checados antes dos patterns. */
  allowedHosts?: string[]
  /** Resolver DNS injetável; default usa `node:dns` (A + AAAA + getaddrinfo). */
  lookup?: DnsLookup
}

export type SandboxUrlCheck = {
  allowed: boolean
  /** IPs públicos resolvidos (vazio p/ IP literal — host já é o IP). Use p/ DNS pinning. */
  pinnedIps: string[]
}

const DENY: SandboxUrlCheck = { allowed: false, pinnedIps: [] }

// ---- IP público (FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) ----

function ipv4Octets(ip: string): number[] | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const nums = parts.map((p) => Number(p))
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null
  return nums
}

/** True se o IPv4 está em range privado ou reservado (não-roteável publicamente). */
function isReservedIpv4(ip: string): boolean {
  const o = ipv4Octets(ip)
  if (!o) return true
  const [a, b, c] = o as [number, number, number, number]
  if (a === 0) return true // 0.0.0.0/8
  if (a === 10) return true // 10.0.0.0/8
  if (a === 127) return true // loopback 127.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true // link-local 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 0 && c <= 2) return true // 192.0.0/23 (IETF) + TEST-NET-1
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true // benchmark 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true // TEST-NET-3
  if (a >= 224) return true // multicast 224/4 + reservado 240/4 + broadcast
  return false
}

/**
 * Expande um literal IPv6 (com `::` e/ou sufixo IPv4 embutido) em 16 bytes.
 * Retorna null se malformado. Crítico p/ SSRF: `new URL` normaliza
 * `::ffff:127.0.0.1` para a forma hex `::ffff:7f00:1`, então a checagem precisa
 * operar sobre os bytes, não sobre a notação textual.
 */
function ipv6ToBytes(ip: string): number[] | null {
  let s = ip.toLowerCase().split('%')[0] ?? ''
  if (s === '') return null

  // Converte sufixo IPv4 embutido (ex.: ::ffff:127.0.0.1) em dois hextets.
  const v4 = s.match(/(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (v4 && v4[1]) {
    const o = ipv4Octets(v4[1])
    if (!o) return null
    const [a, b, c, d] = o as [number, number, number, number]
    const h1 = ((a << 8) | b).toString(16)
    const h2 = ((c << 8) | d).toString(16)
    s = s.slice(0, v4.index) + h1 + ':' + h2
  }

  const halves = s.split('::')
  if (halves.length > 2) return null
  const splitGroups = (part: string): string[] => (part === '' ? [] : part.split(':'))
  const head = splitGroups(halves[0] ?? '')
  const tail = halves.length === 2 ? splitGroups(halves[1] ?? '') : null

  let groups: string[]
  if (tail === null) {
    groups = head
  } else {
    const fill = 8 - head.length - tail.length
    if (fill < 0) return null
    groups = [...head, ...Array<string>(fill).fill('0'), ...tail]
  }
  if (groups.length !== 8) return null

  const bytes: number[] = []
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null
    const v = Number.parseInt(g, 16)
    bytes.push((v >> 8) & 0xff, v & 0xff)
  }
  return bytes
}

/** True se o IPv6 está em range não-roteável publicamente (opera sobre bytes). */
function isReservedIpv6(ip: string): boolean {
  const b = ipv6ToBytes(ip)
  if (!b || b.length !== 16) return true
  const at = (i: number): number => b[i] ?? 0

  if (b.every((x) => x === 0)) return true // :: unspecified
  if (b.slice(0, 15).every((x) => x === 0) && at(15) === 1) return true // ::1 loopback
  if ((at(0) & 0xfe) === 0xfc) return true // fc00::/7 ULA
  if (at(0) === 0xfe && (at(1) & 0xc0) === 0x80) return true // fe80::/10 link-local
  if (at(0) === 0xff) return true // ff00::/8 multicast
  if (at(0) === 0x20 && at(1) === 0x01 && at(2) === 0x0d && at(3) === 0xb8) return true // 2001:db8::/32

  const embeddedV4 = (): boolean =>
    isReservedIpv4(`${at(12)}.${at(13)}.${at(14)}.${at(15)}`)
  // IPv4-mapped ::ffff:0:0/96
  if (b.slice(0, 10).every((x) => x === 0) && at(10) === 0xff && at(11) === 0xff) return embeddedV4()
  // NAT64 64:ff9b::/96
  if (at(0) === 0x00 && at(1) === 0x64 && at(2) === 0xff && at(3) === 0x9b) return embeddedV4()
  // IPv4-compatible (deprecated) ::a.b.c.d (mas não :: nem ::1, já tratados)
  if (b.slice(0, 12).every((x) => x === 0)) return embeddedV4()

  return false
}

/** True se `ip` é um endereço público (não privado/reservado). String não-IP → false. */
export function isPublicIp(ip: string): boolean {
  const family = isIP(ip)
  if (family === 4) return !isReservedIpv4(ip)
  if (family === 6) return !isReservedIpv6(ip)
  return false
}

// ---- Allowlist de hosts ----

function hostMatchesAllowlist(host: string, allowedHosts: string[]): boolean {
  for (const registryHost of allowedHosts) {
    if (registryHost.trim().toLowerCase() === host) return true
  }
  for (const pattern of SANDBOX_ALLOWED_HOST_PATTERNS) {
    const p = pattern.trim().toLowerCase()
    if (p === '') continue
    if (p === host) return true
    if (p.startsWith('*.') && host.endsWith(p.slice(1))) return true
  }
  return false
}

// ---- Resolução DNS default ----

async function defaultLookup(host: string): Promise<string[]> {
  const settled = await Promise.allSettled([
    dns.lookup(host, { all: true }), // getaddrinfo — segue /etc/hosts + CNAME (v4+v6)
    dns.resolve4(host),
    dns.resolve6(host),
  ])
  const ips: string[] = []
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue
    for (const entry of result.value) {
      ips.push(typeof entry === 'string' ? entry : entry.address)
    }
  }
  return [...new Set(ips)]
}

/**
 * Verifica se a URL pode ser chamada pelo sandbox. Assíncrona: resolve DNS para
 * bloquear DNS-rebinding (host público que aponta para IP interno) e devolve os
 * IPs públicos resolvidos (`pinnedIps`) para o chamador pinar a conexão real.
 */
export async function isSandboxUrlAllowed(
  rawUrl: string,
  opts: SandboxUrlOptions = {},
): Promise<SandboxUrlCheck> {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return DENY
  }

  // 1. Scheme: HTTPS-only (hardening). Bloqueia http/ftp/file/data.
  if (url.protocol !== 'https:') return DENY

  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === '') return DENY

  // 2. Bloqueia nomes locais e hosts sem ponto (cobre também IPv6 literal,
  //    que não tem '.', exceto quando carrega um sufixo IPv4 — tratado no
  //    branch de IP literal abaixo).
  const isIpLiteral = isIP(host) !== 0
  if (
    !isIpLiteral &&
    (host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      !host.includes('.'))
  ) {
    return DENY
  }

  // 3. Allowlist (registry hosts primeiro, depois patterns).
  if (!hostMatchesAllowlist(host, opts.allowedHosts ?? [])) return DENY

  // 4. IP literal → exige IP público. Sem pinning (o host já é o IP).
  if (isIpLiteral) {
    return isPublicIp(host) ? { allowed: true, pinnedIps: [] } : DENY
  }

  // 5. Hostname → resolve DNS e exige que TODOS os IPs sejam públicos.
  const lookup = opts.lookup ?? defaultLookup
  let ips: string[]
  try {
    ips = await lookup(host)
  } catch {
    return DENY
  }
  if (ips.length === 0) return DENY
  if (!ips.every((ip) => isPublicIp(ip))) return DENY
  return { allowed: true, pinnedIps: ips }
}
