import { describe, expect, it } from 'vitest'
import { toPublicPayload } from './publicPayload'
import type { ResolvedAccess } from './resolver'

describe('toPublicPayload', () => {
  it('strip campos internos (approverEmail não vaza)', () => {
    const internal: ResolvedAccess = {
      enabled: true,
      approvalEnabled: true,
      emailNotificationsReady: false,
      fallbackMode: 'deny',
      bypass: false,
      domain: 'cyrextech.net',
      partnerLabel: 'Cyrex',
      group: 'cyrex',
      approverEmail: 'aprovador@dasa.com.br', // <-- não deve vazar
      matchedRules: ['Cyrex'],
      allowedProducts: ['token-service-product'],
      allowedApiSlugs: ['token-service'],
      message: 'ok',
    }
    const pub = toPublicPayload(internal)
    expect(pub).not.toHaveProperty('approverEmail')
    expect(pub.partnerLabel).toBe('Cyrex')
    expect(pub.allowedProducts).toEqual(['token-service-product'])
  })
})
