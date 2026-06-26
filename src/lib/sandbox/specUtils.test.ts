import { describe, expect, it } from 'vitest'
import {
  buildSandboxQueryString,
  findOperation,
  inferEnvironmentFromServer,
  listServerUrls,
  parseSpec,
  resolvePathTemplate,
  sanitizeUrlForOutput,
} from './specUtils'

describe('specUtils', () => {
  describe('listServerUrls', () => {
    it('lista servers OpenAPI 3 normalizando trailing slash', () => {
      const spec = { servers: [{ url: 'https://a.dasa.com.br/' }, { url: 'https://b.dasa.com.br' }] }
      expect(listServerUrls(spec)).toEqual(['https://a.dasa.com.br', 'https://b.dasa.com.br'])
    })

    it('infere server de Swagger 2.0 (host + basePath + schemes) — SBX-SWAGGER2-INFER', () => {
      const spec = {
        swagger: '2.0',
        host: 'api-gateway-01-hml.dasa.com.br',
        basePath: '/v1',
        schemes: ['https'],
      } as unknown as Parameters<typeof listServerUrls>[0]
      expect(listServerUrls(spec)).toEqual(['https://api-gateway-01-hml.dasa.com.br/v1'])
    })

    it('Swagger 2.0 sem host → vazio', () => {
      const spec = { swagger: '2.0' } as unknown as Parameters<typeof listServerUrls>[0]
      expect(listServerUrls(spec)).toEqual([])
    })
  })

  describe('inferEnvironmentFromServer', () => {
    it('detecta hml por -hml e .hml.', () => {
      expect(inferEnvironmentFromServer('https://api-gateway-01-hml.dasa.com.br')).toBe('hml')
      expect(inferEnvironmentFromServer('https://api.hml.dasa.com.br')).toBe('hml')
    })

    it('detecta dev e prd', () => {
      expect(inferEnvironmentFromServer('https://api-dev.dasa.com.br')).toBe('dev')
      expect(inferEnvironmentFromServer('https://api-prd.dasa.com.br')).toBe('prd')
      expect(inferEnvironmentFromServer('https://prod.dasa.com.br')).toBe('prd')
    })

    it('fallback usa isHmlPortal', () => {
      expect(inferEnvironmentFromServer('https://api.dasa.com.br')).toBe('dev')
      expect(inferEnvironmentFromServer('https://api.dasa.com.br', { isHmlPortal: true })).toBe('hml')
    })
  })

  describe('sanitizeUrlForOutput', () => {
    it('mantém scheme/host/porta/path e descarta query, fragment e credenciais', () => {
      expect(sanitizeUrlForOutput('https://u:p@api.dasa.com.br:8443/v1/x?token=abc#frag')).toBe(
        'https://api.dasa.com.br:8443/v1/x',
      )
    })

    it('porta default é omitida', () => {
      expect(sanitizeUrlForOutput('https://api.dasa.com.br/ping?q=1')).toBe(
        'https://api.dasa.com.br/ping',
      )
    })

    it('URL malformada → vazio', () => {
      expect(sanitizeUrlForOutput('not a url')).toBe('')
    })
  })

  describe('buildSandboxQueryString', () => {
    it('codifica em RFC 3986 (espaço → %20)', () => {
      expect(buildSandboxQueryString({ q: 'a b', 'x&y': 'z=1' })).toBe('q=a%20b&x%26y=z%3D1')
    })

    it('query vazia → string vazia', () => {
      expect(buildSandboxQueryString({})).toBe('')
    })
  })

  describe('findOperation / resolvePathTemplate (regressão)', () => {
    it('encontra operação case-insensitive no método', () => {
      const spec = { paths: { '/ping': { get: { responses: {} } } } }
      expect(findOperation(spec, '/ping', 'GET')).not.toBeNull()
      expect(findOperation(spec, '/ping', 'POST')).toBeNull()
    })

    it('substitui placeholders e deixa literal o que falta', () => {
      expect(resolvePathTemplate('/users/{id}', { id: '42' })).toBe('/users/42')
      expect(resolvePathTemplate('/users/{id}', {})).toContain('{id}')
    })

    it('parseSpec retorna null para conteúdo vazio', () => {
      expect(parseSpec('')).toBeNull()
    })
  })
})
