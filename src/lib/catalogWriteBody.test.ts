// @vitest-environment node
// Multipart/form-data exige o FormData/File do undici (env node); no jsdom o
// File global colide com a checagem webidl do undici em request.formData().
import { describe, expect, it } from 'vitest'
import { parseCatalogWriteBody } from './catalogWriteBody'

function jsonReq(body: unknown): Request {
  return new Request('http://localhost/x', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

type Part = { name: string; value: string; filename?: string; contentType?: string }

// Constrói um Request multipart com corpo bruto (evita o File global do jsdom,
// incompatível com o FormData do undici).
function multipartReq(parts: Part[]): Request {
  const boundary = '----wftest'
  const chunks: string[] = []
  for (const part of parts) {
    chunks.push(`--${boundary}`)
    if (part.filename) {
      chunks.push(`Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"`)
      chunks.push(`Content-Type: ${part.contentType ?? 'application/octet-stream'}`)
    } else {
      chunks.push(`Content-Disposition: form-data; name="${part.name}"`)
    }
    chunks.push('', part.value)
  }
  chunks.push(`--${boundary}--`, '')
  return new Request('http://localhost/x', {
    method: 'POST',
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body: chunks.join('\r\n'),
  })
}

describe('parseCatalogWriteBody', () => {
  it('repassa JSON direto', async () => {
    expect(await parseCatalogWriteBody(jsonReq({ title: 'x', isPublished: true }))).toEqual({
      title: 'x',
      isPublished: true,
    })
  })

  it('multipart: arquivo de spec + campos coagidos', async () => {
    const req = multipartReq([
      { name: 'title', value: 'Pets' },
      { name: 'slug', value: 'pets' },
      { name: 'isPublished', value: 'true' },
      { name: 'apiProducts', value: 'p1' },
      { name: 'apiProducts', value: 'p2' },
      { name: 'categories', value: 'Resultados' },
      { name: 'spec', value: '{"openapi":"3.0.0"}', filename: 'openapi.json', contentType: 'application/json' },
    ])

    const body = (await parseCatalogWriteBody(req)) as Record<string, unknown>
    expect(body.title).toBe('Pets')
    expect(body.slug).toBe('pets')
    expect(body.isPublished).toBe(true)
    expect(body.apiProducts).toEqual(['p1', 'p2'])
    expect(body.categories).toEqual(['Resultados'])
    expect(body.openapiSpec).toBe('{"openapi":"3.0.0"}')
  })

  it('multipart: spec como texto (sem arquivo)', async () => {
    const req = multipartReq([{ name: 'openapiSpec', value: 'openapi: 3.0.0' }])
    const body = (await parseCatalogWriteBody(req)) as Record<string, unknown>
    expect(body.openapiSpec).toBe('openapi: 3.0.0')
  })
})
