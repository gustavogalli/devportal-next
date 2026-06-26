import { describe, expect, it } from 'vitest'
import {
  SANDBOX_DEFAULT_DNS_OVERRIDES_HML,
  extractSpecProxyNames,
  resolveSandboxDestination,
  sandboxDnsOverrideForHost,
} from './destination'
import type { OpenApiDocument } from '../spec/types'

describe('destination — resolveSandboxDestination + DNS override', () => {
  describe('sandboxDnsOverrideForHost', () => {
    it('aplica o default HML só quando isHmlPortal e sem overrides explícitos', () => {
      expect(
        sandboxDnsOverrideForHost('api-gateway-01-hml.dasa.com.br', { isHmlPortal: true }),
      ).toBe('34.160.12.34')
      // sem isHmlPortal → sem default
      expect(sandboxDnsOverrideForHost('api-gateway-01-hml.dasa.com.br')).toBe('')
    })

    it('usa overrides explícitos (STATE) por cima do default', () => {
      const ip = sandboxDnsOverrideForHost('api.dasa.com.br', {
        dnsOverrides: { 'api.dasa.com.br': '34.8.8.8' },
      })
      expect(ip).toBe('34.8.8.8')
    })

    it('descarta override que não é IP público', () => {
      expect(
        sandboxDnsOverrideForHost('api.dasa.com.br', {
          dnsOverrides: { 'api.dasa.com.br': '10.0.0.1' },
        }),
      ).toBe('')
    })

    it('host vazio → vazio; default HML é o host esperado', () => {
      expect(sandboxDnsOverrideForHost('', { isHmlPortal: true })).toBe('')
      expect(SANDBOX_DEFAULT_DNS_OVERRIDES_HML['api-gateway-01-hml.dasa.com.br']).toBe('34.160.12.34')
    })
  })

  describe('extractSpecProxyNames', () => {
    it('coleta de x-apigee-proxy(es)/x-proxy(es) e dedup', () => {
      const spec: OpenApiDocument = {
        'x-apigee-proxy': 'p1',
        'x-apigee-proxies': ['p1', 'p2'],
        'x-proxies': ['p3'],
      }
      expect(extractSpecProxyNames(spec).sort()).toEqual(['p1', 'p2', 'p3'])
    })

    it('spec sem extensões → vazio', () => {
      expect(extractSpecProxyNames({})).toEqual([])
    })
  })

  describe('resolveSandboxDestination', () => {
    const spec: OpenApiDocument = {
      servers: [{ url: 'https://api-gateway-01-hml.dasa.com.br' }],
      'x-apigee-proxies': ['proxy-hml'],
      'x-apigee-products': [{ name: 'vinc-product' }],
    }

    it('monta o destination faithful (host/environment/proxies/products/operation)', () => {
      const dest = resolveSandboxDestination(
        spec,
        'https://api-gateway-01-hml.dasa.com.br/',
        '/ping',
        'get',
        { isHmlPortal: true },
      )
      expect(dest.allowed).toBe(true)
      expect(dest.reason).toBe('openapi_server_registry_match')
      expect(dest.apigeeHost).toBe('api-gateway-01-hml.dasa.com.br')
      expect(dest.allowedHosts).toEqual(['api-gateway-01-hml.dasa.com.br'])
      expect(dest.environment).toBe('hml')
      expect(dest.proxies).toEqual(['proxy-hml'])
      expect(dest.products).toEqual(['vinc-product'])
      expect(dest.dnsOverride).toBe('34.160.12.34')
      expect(dest.operation).toEqual({ method: 'GET', path: '/ping' })
      expect(dest.backend).toBe('resolved_by_apigee_proxy')
    })

    it('enriquece proxies/environments com produtos injetados (match por spec product)', () => {
      const dest = resolveSandboxDestination(
        spec,
        'https://api-gateway-01-hml.dasa.com.br',
        '/ping',
        'GET',
        {
          products: [
            { id: 'vinc-product', proxies: ['extra-proxy'], environments: ['hml', 'eval'] },
            { id: 'unrelated', proxies: ['nope'] },
          ],
        },
      )
      expect(dest.proxies).toEqual(['proxy-hml', 'extra-proxy'])
      expect(dest.environments).toContain('eval')
      expect(dest.proxies).not.toContain('nope')
    })

    it('match por linkedApis (slug/label) quando a spec não declara produtos', () => {
      const specNoProducts: OpenApiDocument = {
        servers: [{ url: 'https://api-gateway-01-hml.dasa.com.br' }],
      }
      const dest = resolveSandboxDestination(
        specNoProducts,
        'https://api-gateway-01-hml.dasa.com.br',
        '/ping',
        'GET',
        {
          slug: 'vinc-fhir',
          products: [{ id: 'p', linkedApis: ['vinc-fhir'], proxies: ['linked-proxy'] }],
        },
      )
      expect(dest.proxies).toEqual(['linked-proxy'])
    })

    it('server sem host (URL inválida) → allowed false', () => {
      const dest = resolveSandboxDestination({}, 'not-a-url', '/x', 'GET')
      expect(dest.allowed).toBe(false)
      expect(dest.reason).toBe('server_not_declared_in_openapi')
    })
  })
})
