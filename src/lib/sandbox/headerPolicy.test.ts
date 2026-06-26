import { describe, expect, it } from 'vitest'
import {
  SANDBOX_BASE_ALLOWED_HEADERS,
  SANDBOX_FORBIDDEN_HEADERS,
  filterSandboxHeaders,
  operationAllowedHeaderNames,
} from './headerPolicy'
import type { OpenApiDocument } from '../spec/types'

const emptySpec: OpenApiDocument = {}

describe('headerPolicy — allowlist/denylist de headers do sandbox', () => {
  describe('constantes', () => {
    it('allowlist base tem os 10 nomes esperados, incluindo authorization', () => {
      expect(SANDBOX_BASE_ALLOWED_HEADERS).toHaveLength(10)
      expect(SANDBOX_BASE_ALLOWED_HEADERS).toContain('authorization')
      expect(SANDBOX_BASE_ALLOWED_HEADERS).toContain('apikey')
      expect(SANDBOX_BASE_ALLOWED_HEADERS).toContain('api-key')
    })

    it('denylist tem os 15 nomes hop-by-hop/spoofing', () => {
      expect(SANDBOX_FORBIDDEN_HEADERS.size).toBe(15)
      for (const name of [
        'connection',
        'content-length',
        'cookie',
        'forwarded',
        'host',
        'proxy-authorization',
        'set-cookie',
        'te',
        'transfer-encoding',
        'upgrade',
        'via',
        'x-forwarded-for',
        'x-forwarded-host',
        'x-forwarded-proto',
        'x-real-ip',
      ]) {
        expect(SANDBOX_FORBIDDEN_HEADERS.has(name)).toBe(true)
      }
    })
  })

  describe('filterSandboxHeaders', () => {
    it('mantém headers da allowlist base (case-insensitive na grafia)', () => {
      const out = filterSandboxHeaders(
        { Accept: 'application/json', Authorization: 'Bearer x', 'X-Request-Id': 'r1' },
        {},
        emptySpec,
      )
      expect(out).toEqual({
        Accept: 'application/json',
        Authorization: 'Bearer x',
        'X-Request-Id': 'r1',
      })
    })

    it('corta headers fora da allowlist', () => {
      const out = filterSandboxHeaders({ 'X-Custom-Thing': 'v', Accept: 'a' }, {}, emptySpec)
      expect(out).toEqual({ Accept: 'a' })
    })

    it('corta headers proibidos mesmo que pareçam aceitáveis (cookie, host)', () => {
      const out = filterSandboxHeaders(
        { Cookie: 'sid=1', Host: 'evil', Accept: 'a' },
        {},
        emptySpec,
      )
      expect(out).toEqual({ Accept: 'a' })
    })

    it('permite header derivado de parâmetro in:header da operação', () => {
      const operation = { parameters: [{ name: 'X-Tenant-Id', in: 'header' }] }
      const out = filterSandboxHeaders({ 'x-tenant-id': 'acme', 'x-other': 'no' }, operation, emptySpec)
      expect(out).toEqual({ 'x-tenant-id': 'acme' })
    })

    it('ignora parâmetros que não são in:header', () => {
      const operation = { parameters: [{ name: 'limit', in: 'query' }] }
      const out = filterSandboxHeaders({ limit: '10' }, operation, emptySpec)
      expect(out).toEqual({})
    })

    it('permite header de securityScheme apiKey em header (resolvido da spec)', () => {
      const spec: OpenApiDocument = {
        components: {
          securitySchemes: { ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-Gateway-Key' } },
        },
      }
      const operation = { security: [{ ApiKeyAuth: [] }] }
      const out = filterSandboxHeaders({ 'x-gateway-key': 'k', evil: 'x' }, operation, spec)
      expect(out).toEqual({ 'x-gateway-key': 'k' })
    })

    it('apiKey em query não vira header permitido', () => {
      const spec: OpenApiDocument = {
        components: {
          securitySchemes: { Q: { type: 'apiKey', in: 'query', name: 'access_token' } },
        },
      }
      const operation = { security: [{ Q: [] }] }
      const out = filterSandboxHeaders({ access_token: 'k' }, operation, spec)
      expect(out).toEqual({})
    })
  })

  describe('operationAllowedHeaderNames', () => {
    it('dedup e lowercase de params + securitySchemes', () => {
      const spec: OpenApiDocument = {
        components: {
          securitySchemes: { K: { type: 'apiKey', in: 'header', name: 'X-Key' } },
        },
      }
      const operation = {
        parameters: [
          { name: 'X-Key', in: 'header' },
          { name: 'X-Trace', in: 'header' },
        ],
        security: [{ K: [] }],
      }
      const names = operationAllowedHeaderNames(operation, spec)
      expect(names.sort()).toEqual(['x-key', 'x-trace'])
    })

    it('operação sem parâmetros nem security retorna vazio', () => {
      expect(operationAllowedHeaderNames({}, emptySpec)).toEqual([])
    })
  })
})
