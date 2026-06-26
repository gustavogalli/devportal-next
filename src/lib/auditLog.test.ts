import { afterEach, describe, expect, it, vi } from 'vitest'
import { auditLog } from './auditLog'

describe('auditLog (Wave 9.1)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('emite JSON estruturado para stdout (audit:true)', () => {
    const spy = vi.spyOn(console, 'info').mockImplementation(() => {})
    auditLog({
      endpoint: 'admin/partner-access',
      action: 'read',
      userId: 'do_silva',
      requestId: 'req-1',
    })
    expect(spy).toHaveBeenCalledTimes(1)
    const json = JSON.parse(spy.mock.calls[0]?.[0] as string)
    expect(json.audit).toBe(true)
    expect(json.endpoint).toBe('admin/partner-access')
    expect(json.action).toBe('read')
    expect(json.requestId).toBe('req-1')
    expect(typeof json.timestamp).toBe('string')
  })

  it('trunca userId longo (PII)', () => {
    const spy = vi.spyOn(console, 'info').mockImplementation(() => {})
    auditLog({
      endpoint: 'admin/overview',
      action: 'read',
      userId: 'do_silva_super_long_id',
      requestId: '-',
    })
    const json = JSON.parse(spy.mock.calls[0]?.[0] as string)
    expect(json.userId).toBe('do_silva****')
  })

  it('inclui metadata opcional só quando passada', () => {
    const spy = vi.spyOn(console, 'info').mockImplementation(() => {})
    auditLog({
      endpoint: 'x',
      action: 'read',
      userId: 'u',
      requestId: '-',
      metadata: { count: 5 },
    })
    expect(JSON.parse(spy.mock.calls[0]?.[0] as string).metadata).toEqual({ count: 5 })
  })
})
