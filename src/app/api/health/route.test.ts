import { describe, expect, it } from 'vitest'
import { GET, HEAD } from './route'

describe('GET /api/health', () => {
  it('returns 200 with {status: "ok"}', async () => {
    const response = GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/application\/json/i)
    expect(response.headers.get('cache-control')).toMatch(/no-store/)
    expect(response.headers.get('pragma')).toBe('no-cache')

    const body = await response.json()
    expect(body).toEqual({ status: 'ok' })
  })

  it('does NOT expose process.pid / uptime / node version (CWE-200)', async () => {
    const body = await GET().json()
    expect(body).not.toHaveProperty('pid')
    expect(body).not.toHaveProperty('uptime')
    expect(body).not.toHaveProperty('node')
  })
})

describe('HEAD /api/health', () => {
  it('returns 200 with empty body but same headers as GET', async () => {
    const response = HEAD()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/application\/json/i)
    expect(response.headers.get('cache-control')).toMatch(/no-store/)

    const text = await response.text()
    expect(text).toBe('')
  })
})
