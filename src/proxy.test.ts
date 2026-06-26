import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { applyXsrfHeaderAlias, proxy } from './proxy'

// Test do middleware Next.js 16 (`proxy.ts` — sucessor de `middleware.ts`).
// Wave 11.1 — fechando gap de cobertura identificado em review 2026-06-16
// (proxy.ts estava no exclude do vitest.config.ts).
//
// Estratégia: NextRequest é construível diretamente — testamos os 3 branches
// (CSRF block, propagation, GET passthrough).

function makeReq(
  url: string,
  init: { method?: string; headers?: Record<string, string> } = {},
): NextRequest {
  return new NextRequest(url, init)
}

describe('proxy.ts — Next 16 middleware', () => {
  describe('CSRF (Origin === Host)', () => {
    it('403 em POST /api/portal/* com Origin de outro host', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps', {
        method: 'POST',
        headers: {
          host: 'portal.dasa.com.br',
          origin: 'https://evil.com',
        },
      })
      const res = proxy(req)
      expect(res.status).toBe(403)
      // x-request-id sempre presente
      expect(res.headers.get('x-request-id')).toBeTruthy()
    })

    it('403 em PUT sem Origin header', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps/x', {
        method: 'PUT',
        headers: { host: 'portal.dasa.com.br' },
      })
      const res = proxy(req)
      expect(res.status).toBe(403)
    })

    it('403 quando Origin é URL malformada', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps', {
        method: 'POST',
        headers: {
          host: 'portal.dasa.com.br',
          origin: 'not-a-url',
        },
      })
      const res = proxy(req)
      expect(res.status).toBe(403)
    })

    it('passa POST /api/portal/* quando Origin === Host', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps', {
        method: 'POST',
        headers: {
          host: 'portal.dasa.com.br',
          origin: 'https://portal.dasa.com.br',
        },
      })
      const res = proxy(req)
      // NextResponse.next() não retorna status 403 — passa adiante.
      expect(res.status).not.toBe(403)
      expect(res.headers.get('x-request-id')).toBeTruthy()
    })

    it('passa GET /api/portal/* sem checar CSRF (não-mutante)', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/catalog', {
        method: 'GET',
        headers: { host: 'portal.dasa.com.br' },
      })
      const res = proxy(req)
      expect(res.status).not.toBe(403)
    })

    it('passa POST fora de /api/portal/* (e.g. /api/auth/* deixa NextAuth tratar)', () => {
      const req = makeReq('https://portal.dasa.com.br/api/auth/login', {
        method: 'POST',
        headers: { host: 'portal.dasa.com.br' },
      })
      const res = proxy(req)
      expect(res.status).not.toBe(403)
    })

    it('403 quando Sec-Fetch-Site é cross-site (mesmo com Origin válido)', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps', {
        method: 'POST',
        headers: {
          host: 'portal.dasa.com.br',
          origin: 'https://portal.dasa.com.br',
          'sec-fetch-site': 'cross-site',
        },
      })
      expect(proxy(req).status).toBe(403)
    })

    it('passa POST sem Origin mas com Referer same-origin (fallback)', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps', {
        method: 'POST',
        headers: {
          host: 'portal.dasa.com.br',
          referer: 'https://portal.dasa.com.br/apps',
        },
      })
      expect(proxy(req).status).not.toBe(403)
    })

    it('403 com Referer de outro host quando Origin ausente', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps', {
        method: 'POST',
        headers: {
          host: 'portal.dasa.com.br',
          referer: 'https://evil.com/x',
        },
      })
      expect(proxy(req).status).toBe(403)
    })

    it('passa quando Origin sem porta casa Host (porta default 443)', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps', {
        method: 'POST',
        headers: {
          host: 'portal.dasa.com.br:443',
          origin: 'https://portal.dasa.com.br',
        },
      })
      expect(proxy(req).status).not.toBe(403)
    })

    it('403 quando a porta da Origin difere do Host', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/apps', {
        method: 'POST',
        headers: {
          host: 'portal.dasa.com.br:8443',
          origin: 'https://portal.dasa.com.br',
        },
      })
      expect(proxy(req).status).toBe(403)
    })
  })

  describe('applyXsrfHeaderAlias (X-XSRF-TOKEN → X-CSRF-Token)', () => {
    it('copia X-XSRF-TOKEN para X-CSRF-Token quando este está ausente', () => {
      const h = new Headers({ 'x-xsrf-token': 'tok-123' })
      applyXsrfHeaderAlias(h)
      expect(h.get('x-csrf-token')).toBe('tok-123')
    })

    it('não sobrescreve um X-CSRF-Token já presente', () => {
      const h = new Headers({ 'x-xsrf-token': 'tok-123', 'x-csrf-token': 'original' })
      applyXsrfHeaderAlias(h)
      expect(h.get('x-csrf-token')).toBe('original')
    })

    it('no-op quando nenhum dos dois headers está presente', () => {
      const h = new Headers()
      applyXsrfHeaderAlias(h)
      expect(h.get('x-csrf-token')).toBeNull()
    })
  })

  describe('x-request-id propagation', () => {
    it('echo x-request-id existente', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/catalog', {
        method: 'GET',
        headers: { host: 'portal.dasa.com.br', 'x-request-id': 'req-abc' },
      })
      const res = proxy(req)
      expect(res.headers.get('x-request-id')).toBe('req-abc')
    })

    it('gera UUID quando x-request-id ausente', () => {
      const req = makeReq('https://portal.dasa.com.br/api/portal/catalog', {
        method: 'GET',
        headers: { host: 'portal.dasa.com.br' },
      })
      const res = proxy(req)
      expect(res.headers.get('x-request-id')).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      )
    })

    it('UUIDs gerados são únicos entre requests', () => {
      const req1 = makeReq('https://portal.dasa.com.br/x', { method: 'GET' })
      const req2 = makeReq('https://portal.dasa.com.br/x', { method: 'GET' })
      const a = proxy(req1).headers.get('x-request-id')
      const b = proxy(req2).headers.get('x-request-id')
      expect(a).not.toBe(b)
    })
  })
})
