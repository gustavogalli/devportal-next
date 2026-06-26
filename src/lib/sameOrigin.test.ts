import { describe, expect, it } from 'vitest'
import { isCrossSite, isSameOrigin } from './sameOrigin'

// CSRF same-origin: compara Origin/Referer com o Host por host+porta. Atrás do
// Nginx o Node fala HTTP, então o scheme precisa vir de `x-forwarded-proto`
// (https) — senão a porta efetiva da request vira 80 e bate contra a 443 do
// Origin → 403 em TODA mutação same-origin legítima.

function req(headers: Record<string, string>, url = 'http://localhost/api/portal/apps'): Request {
  return new Request(url, { method: 'POST', headers })
}

describe('isSameOrigin', () => {
  it('aceita Origin https quando x-forwarded-proto=https (Node atrás do Nginx em http)', () => {
    // Cenário de produção: request chega no Node como http (127.0.0.1), Nginx
    // injeta x-forwarded-proto=https; o Origin do browser é https sem porta.
    const r = req({
      host: 'portal.dasa.com.br',
      origin: 'https://portal.dasa.com.br',
      'x-forwarded-proto': 'https',
    })
    expect(isSameOrigin(r)).toBe(true)
  })

  it('SEM x-forwarded-proto, usa o protocolo da própria request (dev http)', () => {
    const r = req({ host: 'localhost', origin: 'http://localhost' })
    expect(isSameOrigin(r)).toBe(true)
  })

  it('bloqueia Origin cross-site mesmo com x-forwarded-proto=https', () => {
    const r = req({
      host: 'portal.dasa.com.br',
      origin: 'https://evil.example',
      'x-forwarded-proto': 'https',
    })
    expect(isSameOrigin(r)).toBe(false)
  })

  it('cai para Referer quando Origin ausente', () => {
    const r = req({
      host: 'portal.dasa.com.br',
      referer: 'https://portal.dasa.com.br/reset',
      'x-forwarded-proto': 'https',
    })
    expect(isSameOrigin(r)).toBe(true)
  })

  it('bloqueia quando Origin e Referer ausentes', () => {
    expect(isSameOrigin(req({ host: 'portal.dasa.com.br', 'x-forwarded-proto': 'https' }))).toBe(
      false,
    )
  })
})

describe('isCrossSite', () => {
  it('detecta Sec-Fetch-Site: cross-site', () => {
    expect(isCrossSite(req({ 'sec-fetch-site': 'cross-site' }))).toBe(true)
    expect(isCrossSite(req({ 'sec-fetch-site': 'same-origin' }))).toBe(false)
    expect(isCrossSite(req({}))).toBe(false)
  })
})
