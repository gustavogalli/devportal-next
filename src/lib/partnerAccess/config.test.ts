import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetPartnerAccessConfigForTests,
  defaultPartnerAccessConfig,
  loadPartnerAccessConfig,
} from './config'

const mutableEnv = process.env as Record<string, string | undefined>

describe('defaultPartnerAccessConfig', () => {
  it('matches the PHP default shape (deny mode, 2 examples disabled)', () => {
    const cfg = defaultPartnerAccessConfig()
    expect(cfg.access.enabled).toBe(true)
    expect(cfg.access.fallbackMode).toBe('deny')
    expect(cfg.approval.enabled).toBe(true)
    expect(cfg.domains).toEqual({})
    expect(cfg.roles).toEqual({})
    expect(Object.keys(cfg.examples)).toEqual(['fulano.com.br', 'fulano3.com.br'])
    expect(cfg.examples['fulano.com.br']?.enabled).toBe(false)
  })
})

describe('loadPartnerAccessConfig', () => {
  beforeEach(() => {
    __resetPartnerAccessConfigForTests()
  })

  afterEach(() => {
    __resetPartnerAccessConfigForTests()
    delete mutableEnv.PARTNER_ACCESS_CONFIG
  })

  it('usa defaults quando PARTNER_ACCESS_CONFIG não está definido', () => {
    delete mutableEnv.PARTNER_ACCESS_CONFIG
    const cfg = loadPartnerAccessConfig()
    expect(cfg.access.fallbackMode).toBe('deny')
    expect(cfg.examples['fulano.com.br']).toBeDefined()
  })

  it('parseia JSON válido e merge com defaults via Zod', () => {
    mutableEnv.PARTNER_ACCESS_CONFIG = JSON.stringify({
      access: { enabled: true, fallbackMode: 'public' },
      domains: {
        'cyrextech.net': {
          label: 'Cyrex',
          group: 'cyrex',
          apiProducts: ['token-service-product'],
          enabled: true,
        },
      },
    })
    const cfg = loadPartnerAccessConfig()
    expect(cfg.access.fallbackMode).toBe('public')
    expect(cfg.domains['cyrextech.net']?.label).toBe('Cyrex')
    expect(cfg.domains['cyrextech.net']?.apiProducts).toEqual([
      'token-service-product',
    ])
  })

  it('cai no default e loga quando JSON é malformado', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mutableEnv.PARTNER_ACCESS_CONFIG = '{not valid json'
    const cfg = loadPartnerAccessConfig()
    expect(cfg.access.fallbackMode).toBe('deny')
    expect(consoleSpy).toHaveBeenCalled()
    consoleSpy.mockRestore()
  })

  it('cacheia entre chamadas', () => {
    delete mutableEnv.PARTNER_ACCESS_CONFIG
    const first = loadPartnerAccessConfig()
    const second = loadPartnerAccessConfig()
    expect(second).toBe(first)
  })
})
