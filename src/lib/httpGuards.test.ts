import { describe, expect, it } from 'vitest'
import { checkBodySize, MAX_BODY_BYTES } from './httpGuards'

function reqWith(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost', { method: 'POST', headers })
}

describe('checkBodySize (Wave 7.1.1 fix E.1)', () => {
  it('null quando sem Content-Length (browser não mandou)', () => {
    expect(checkBodySize(reqWith())).toBeNull()
  })

  it('null quando Content-Length dentro do cap', () => {
    expect(checkBodySize(reqWith({ 'content-length': '500' }))).toBeNull()
    expect(
      checkBodySize(reqWith({ 'content-length': String(MAX_BODY_BYTES) })),
    ).toBeNull()
  })

  it('413 quando excede o cap', async () => {
    const r = checkBodySize(reqWith({ 'content-length': String(MAX_BODY_BYTES + 1) }))
    expect(r?.status).toBe(413)
    expect((await r!.json()).message).toMatch(/Body muito grande/)
  })

  it('null para Content-Length malformado (deixa o JSON parser pegar)', () => {
    expect(checkBodySize(reqWith({ 'content-length': 'not-a-number' }))).toBeNull()
  })

  // SEC-01 (review 2026-06-16): defesa CWE-191 integer underflow
  // — atacante poderia mandar Content-Length: -1 + body 10MB e passar pelo cap
  // porque -1 <= 10240 retornava null. Defense-in-depth contra parser layer.
  it('413 para Content-Length negativo (defesa CWE-191 underflow)', () => {
    const r = checkBodySize(reqWith({ 'content-length': '-1' }))
    expect(r?.status).toBe(413)
  })

  it('413 para Content-Length negativo grande', () => {
    const r = checkBodySize(reqWith({ 'content-length': '-99999' }))
    expect(r?.status).toBe(413)
  })

  // RT-V2-10 fix (review 2026-06-16): 413 response inclui x-request-id pra
  // correlação Cloud Logging.
  it('413 inclui x-request-id quando passado (caller propaga)', () => {
    const r = checkBodySize(
      reqWith({ 'content-length': String(MAX_BODY_BYTES + 1) }),
      'req-test-id',
    )
    expect(r?.status).toBe(413)
    expect(r?.headers.get('x-request-id')).toBe('req-test-id')
    expect(r?.headers.get('cache-control')).toMatch(/no-store/)
  })

  it('413 gera UUID fallback quando requestId omitido', () => {
    const r = checkBodySize(reqWith({ 'content-length': String(MAX_BODY_BYTES + 1) }))
    expect(r?.status).toBe(413)
    expect(r?.headers.get('x-request-id')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    )
  })
})
