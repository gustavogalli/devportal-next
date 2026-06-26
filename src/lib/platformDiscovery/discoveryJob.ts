import {
  listApiDeployments,
  listApiProducts,
  listApiProxyNames,
  listEnvironmentNames,
} from '../apigee'
import { stableChecksum } from '../platformAudit/store'

// Job de discovery do Apigee — leitura read-only da Management API (produtos,
// proxies, environments, deployments). O cliente é injetável: em testes usa um
// mock; em runtime usa a Management API via ADC. Nenhuma escrita no Apigee.

export type DiscoveryProduct = {
  id: string
  displayName: string
  environments: string[]
  proxies: string[]
}

export type DiscoveryDeployment = {
  proxy: string
  environment: string
  revision: string
}

export type ApigeeDiscoverySnapshot = {
  generatedAt: string
  checksum: string
  products: DiscoveryProduct[]
  proxies: string[]
  environments: string[]
  deployments: DiscoveryDeployment[]
  counts: {
    products: number
    proxies: number
    environments: number
    deployments: number
  }
}

export interface ApigeeDiscoveryClient {
  listProducts(): Promise<DiscoveryProduct[]>
  listProxies(): Promise<string[]>
  listEnvironments(): Promise<string[]>
  listDeployments(): Promise<DiscoveryDeployment[]>
}

/** Cliente real (ADC) construído sobre os reads de `apigee.ts`. */
export const defaultApigeeDiscoveryClient: ApigeeDiscoveryClient = {
  async listProducts() {
    const resp = await listApiProducts({ expand: true, count: 200 })
    return (resp.apiProduct ?? []).map((p) => ({
      id: p.name,
      displayName: p.displayName ?? p.name,
      environments: p.environments ?? [],
      proxies: p.proxies ?? [],
    }))
  },
  listProxies: listApiProxyNames,
  listEnvironments: listEnvironmentNames,
  async listDeployments() {
    const deployments = await listApiDeployments()
    return deployments.map((d) => ({
      proxy: d.apiProxy ?? '',
      environment: d.environment ?? '',
      revision: d.revision ?? '',
    }))
  },
}

/** Executa uma chamada de leitura com degradação graceful (403/timeout → fallback). */
async function safeRead<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn(`[apigeeDiscoveryJob] ${label} indisponível, fallback:`, message)
    return fallback
  }
}

export async function runApigeeDiscoveryJob(
  opts: { client?: ApigeeDiscoveryClient; generatedAt?: string } = {},
): Promise<ApigeeDiscoverySnapshot> {
  const client = opts.client ?? defaultApigeeDiscoveryClient
  const [products, proxies, environments, deployments] = await Promise.all([
    safeRead('products', () => client.listProducts(), [] as DiscoveryProduct[]),
    safeRead('proxies', () => client.listProxies(), [] as string[]),
    safeRead('environments', () => client.listEnvironments(), [] as string[]),
    safeRead('deployments', () => client.listDeployments(), [] as DiscoveryDeployment[]),
  ])
  return {
    generatedAt: opts.generatedAt ?? new Date().toISOString(),
    checksum: stableChecksum({ products, proxies, environments, deployments }),
    products,
    proxies,
    environments,
    deployments,
    counts: {
      products: products.length,
      proxies: proxies.length,
      environments: environments.length,
      deployments: deployments.length,
    },
  }
}
