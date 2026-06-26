// Resolução de destino do sandbox/try-it.
//
// Monta o objeto `destination` que vai no payload de sucesso do sandbox:
// host/environment/proxies/products derivados da spec + override de DNS por host
// (configurável, com mapeamento default em HML). O cruzamento com produtos Apigee
// (proxies/environments) é **injetável** (`opts.products`) — o serviço decide se
// carrega produtos; sem injeção, proxies vêm das extensões `x-apigee-*` da spec e
// o environment é inferido do host.

import { strListCompact } from '../spec/coerce'
import { extractSpecApiProducts } from '../spec/extract'
import type { OpenApiDocument } from '../spec/types'
import { isPublicIp } from './ssrfGuard'
import { inferEnvironmentFromServer } from './specUtils'

/** Mapa default de override de DNS aplicado quando o portal está em HML. */
export const SANDBOX_DEFAULT_DNS_OVERRIDES_HML: Readonly<Record<string, string>> = {
  'api-gateway-01-hml.dasa.com.br': '34.160.12.34',
}

// Nota: o mapa default acima cobre o gateway HML. Em produção/configuração, os
// overrides podem vir de um store de configuração (`opts.dnsOverrides`).

const SPEC_PROXY_KEYS = ['x-apigee-proxy', 'x-apigee-proxies', 'x-proxy', 'x-proxies'] as const

/** Produto Apigee mínimo necessário para enriquecer proxies/environments. */
export type DestinationProduct = {
  id: string
  proxies?: string[]
  environments?: string[]
  linkedApis?: string[]
}

export type SandboxDestination = {
  allowed: boolean
  reason: string
  serverUrl: string
  environment?: string
  environments?: string[]
  allowedHosts?: string[]
  apigeeHost?: string
  dnsOverride?: string
  proxy?: string
  proxies?: string[]
  backend?: string
  products?: string[]
  operation?: { method: string; path: string }
}

export type ResolveDestinationOptions = {
  /** Produtos Apigee já carregados, p/ enriquecer proxies/environments. */
  products?: DestinationProduct[]
  /** Slug e label do node de catálogo, p/ casar `linkedApis`. */
  slug?: string
  label?: string
  /** Portal rodando em HML (fallback do environment + default DNS override). */
  isHmlPortal?: boolean
  /** Overrides de DNS (STATE) — substitui o default HML quando fornecido. */
  dnsOverrides?: Record<string, string>
}

function mergeUniqueStrings(items: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of items) {
    const value = raw.trim()
    if (value === '' || seen.has(value)) continue
    seen.add(value)
    out.push(value)
  }
  return out
}

/** Nomes de proxy declarados na spec via extensões `x-apigee-proxy(es)` / `x-proxy(es)`. */
export function extractSpecProxyNames(spec: OpenApiDocument): string[] {
  const items: string[] = []
  for (const key of SPEC_PROXY_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(spec, key)) continue
    items.push(...strListCompact(spec[key]))
  }
  return mergeUniqueStrings(items)
}

/**
 * IP de override de DNS para um host. Aplica o mapa default HML quando não há
 * overrides configurados e o portal está em HML; só devolve IP **público**
 * (descarta override privado/reservado).
 */
export function sandboxDnsOverrideForHost(
  rawHost: string,
  opts: { dnsOverrides?: Record<string, string>; isHmlPortal?: boolean } = {},
): string {
  const host = rawHost.trim().toLowerCase()
  if (host === '') return ''

  let overrides = opts.dnsOverrides ?? {}
  if (Object.keys(overrides).length === 0 && opts.isHmlPortal) {
    overrides = SANDBOX_DEFAULT_DNS_OVERRIDES_HML
  }

  const ip = (overrides[host] ?? '').trim()
  if (ip === '' || !isPublicIp(ip)) return ''
  return ip
}

/**
 * Resolve o destino do sandbox a partir da spec + server selecionado. O server
 * precisa estar declarado na spec (incluindo inferência Swagger 2.0). Devolve o
 * objeto `destination` do contrato do sandbox.
 */
export function resolveSandboxDestination(
  spec: OpenApiDocument,
  serverUrl: string,
  pathTemplate: string,
  method: string,
  opts: ResolveDestinationOptions = {},
): SandboxDestination {
  const selectedServer = serverUrl.replace(/\/+$/, '')

  let host = ''
  try {
    host = new URL(selectedServer).hostname.toLowerCase()
  } catch {
    host = ''
  }
  if (host === '') {
    return {
      allowed: false,
      reason: 'server_not_declared_in_openapi',
      serverUrl: selectedServer,
    }
  }

  const specProducts = mergeUniqueStrings(
    extractSpecApiProducts(spec).map((item) => item.name),
  )

  const matchedProducts = (opts.products ?? []).filter((product) => {
    if (specProducts.length > 0 && specProducts.includes(product.id)) return true
    const linkedApis = (product.linkedApis ?? []).map(String)
    return (
      (opts.slug !== undefined && linkedApis.includes(opts.slug)) ||
      (opts.label !== undefined && linkedApis.includes(opts.label))
    )
  })

  const proxyItems = extractSpecProxyNames(spec)
  const environmentItems = [
    inferEnvironmentFromServer(selectedServer, { isHmlPortal: opts.isHmlPortal }),
  ]
  for (const product of matchedProducts) {
    proxyItems.push(...(product.proxies ?? []))
    environmentItems.push(...(product.environments ?? []))
  }
  const proxies = mergeUniqueStrings(proxyItems)
  const environments = mergeUniqueStrings(environmentItems)

  return {
    allowed: true,
    reason: 'openapi_server_registry_match',
    environment: environments[0] ?? '',
    environments,
    serverUrl: selectedServer,
    allowedHosts: [host],
    apigeeHost: host,
    dnsOverride: sandboxDnsOverrideForHost(host, {
      dnsOverrides: opts.dnsOverrides,
      isHmlPortal: opts.isHmlPortal,
    }),
    proxy: proxies[0] ?? '',
    proxies,
    backend: 'resolved_by_apigee_proxy',
    products: specProducts,
    operation: { method: method.toUpperCase(), path: pathTemplate },
  }
}
