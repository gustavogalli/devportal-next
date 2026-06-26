// @vitest-environment node
//
// Ambiente node: `request.formData()` do undici interage mal com o `File` do
// jsdom (mesma razão documentada nos testes de upload do catálogo).

import { describe, expect, it } from 'vitest'
import { decodePayload, normalizePayload } from './payloadDecode'

function jsonReq(body: string): Request {
  return new Request('http://internal/auth', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  })
}

function formReq(body: string): Request {
  return new Request('http://internal/auth', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
}

describe('normalizePayload', () => {
  it('preserva strings comuns sem alterar (não faz trim do valor)', () => {
    expect(normalizePayload({ a: 'hello', b: '  com espaços  ' })).toEqual({
      a: 'hello',
      b: '  com espaços  ',
    })
  })

  it('desembrulha valor string que é um objeto JSON', () => {
    expect(normalizePayload({ headers: '{"X-Foo":"bar"}' })).toEqual({
      headers: { 'X-Foo': 'bar' },
    })
  })

  it('desembrulha valor string que é um array JSON', () => {
    expect(normalizePayload({ tags: '[1,2,3]' })).toEqual({ tags: [1, 2, 3] })
  })

  it('faz trim apenas para detectar o JSON embutido (parseia o conteúdo trimado)', () => {
    expect(normalizePayload({ q: '  {"k":1}  ' })).toEqual({ q: { k: 1 } })
  })

  it('preserva string que começa com { mas não é JSON válido', () => {
    expect(normalizePayload({ a: '{nao-eh-json' })).toEqual({ a: '{nao-eh-json' })
  })

  it('não toca em valores não-string (number, boolean, null)', () => {
    expect(normalizePayload({ n: 42, b: true, z: null })).toEqual({
      n: 42,
      b: true,
      z: null,
    })
  })

  it('é recursivo: desembrulha JSON embutido dentro de JSON embutido', () => {
    expect(normalizePayload({ outer: '{"inner":"[1,2]"}' })).toEqual({
      outer: { inner: [1, 2] },
    })
  })

  it('recorre em objetos e arrays aninhados', () => {
    expect(
      normalizePayload({ nested: { v: '{"x":1}' }, list: ['{"y":2}', 'plain'] }),
    ).toEqual({ nested: { v: { x: 1 } }, list: [{ y: 2 }, 'plain'] })
  })

  it('uma string JSON escalar (não objeto/array) é preservada como está', () => {
    // "true" não começa com { nem [ → preservada; "42" idem.
    expect(normalizePayload({ a: 'true', b: '42' })).toEqual({ a: 'true', b: '42' })
  })
})

describe('decodePayload', () => {
  it('decodifica corpo JSON em objeto', async () => {
    const body = await decodePayload(jsonReq('{"identifier":"alice","password":"x"}'))
    expect(body).toEqual({ identifier: 'alice', password: 'x' })
  })

  it('decodifica corpo application/x-www-form-urlencoded', async () => {
    const body = await decodePayload(
      formReq('identifier=alice&password=secret'),
    )
    expect(body).toEqual({ identifier: 'alice', password: 'secret' })
  })

  it('normaliza JSON embutido também em campos de formulário', async () => {
    const body = await decodePayload(formReq('headers=%7B%22A%22%3A%22B%22%7D'))
    expect(body).toEqual({ headers: { A: 'B' } })
  })

  it('corpo vazio → {}', async () => {
    expect(await decodePayload(jsonReq(''))).toEqual({})
  })

  it('corpo só com espaços → {}', async () => {
    expect(await decodePayload(jsonReq('   '))).toEqual({})
  })

  it('JSON inválido → {} (tolerante)', async () => {
    expect(await decodePayload(jsonReq('nao-eh-json'))).toEqual({})
  })

  it('JSON de topo não-objeto (array) → {}', async () => {
    expect(await decodePayload(jsonReq('[1,2,3]'))).toEqual({})
  })

  it('JSON de topo escalar (number) → {}', async () => {
    expect(await decodePayload(jsonReq('42'))).toEqual({})
  })

  it('sem content-type trata o corpo como JSON', async () => {
    const req = new Request('http://internal/auth', {
      method: 'POST',
      body: '{"a":1}',
    })
    // O undici define content-type text/plain para body string; mesmo assim o
    // caminho não-form lê o corpo cru e interpreta como JSON.
    expect(await decodePayload(req)).toEqual({ a: 1 })
  })
})
