import { describe, expect, it } from 'vitest'
import { extractUpstreamStatus } from './upstreamError'

describe('extractUpstreamStatus', () => {
  it('extrai status quando err é gaxios-like', () => {
    const err = Object.assign(new Error('x'), { response: { status: 404 } })
    expect(extractUpstreamStatus(err)).toBe(404)
  })

  it('retorna undefined quando err não tem response', () => {
    expect(extractUpstreamStatus(new Error('plain'))).toBeUndefined()
  })

  it('retorna undefined quando err é null/string/number', () => {
    expect(extractUpstreamStatus(null)).toBeUndefined()
    expect(extractUpstreamStatus('boom')).toBeUndefined()
    expect(extractUpstreamStatus(503)).toBeUndefined()
  })

  it('retorna undefined quando response.status não é number', () => {
    const err = Object.assign(new Error('x'), { response: { status: '404' } })
    expect(extractUpstreamStatus(err)).toBeUndefined()
  })
})
