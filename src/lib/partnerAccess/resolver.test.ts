import { describe, expect, it } from 'vitest'
import { defaultPartnerAccessConfig, type PartnerAccessConfig } from './config'
import {
  extractEmailDomain,
  matchDomainRule,
  normalizeDomain,
  normalizeMachineToken,
  resolveForUser,
} from './resolver'

function withDomains(domains: PartnerAccessConfig['domains']): PartnerAccessConfig {
  return { ...defaultPartnerAccessConfig(), domains, examples: {} }
}

describe('extractEmailDomain', () => {
  it('extrai e normaliza domain', () => {
    expect(extractEmailDomain('Foo@CyrexTech.net')).toBe('cyrextech.net')
    expect(extractEmailDomain('a@b.example.com.br')).toBe('b.example.com.br')
  })

  it('retorna vazio para email sem @ ou inválido', () => {
    expect(extractEmailDomain('not-an-email')).toBe('')
    expect(extractEmailDomain('foo@')).toBe('')
  })
})

describe('normalizeDomain', () => {
  it('aceita wildcard *.x', () => {
    expect(normalizeDomain('*.example.com.br')).toBe('*.example.com.br')
  })

  it('rejeita wildcard parcial (*example)', () => {
    expect(normalizeDomain('*example.com')).toBe('')
  })

  it('strip caracteres inválidos', () => {
    expect(normalizeDomain('  Foo!Bar.com  ')).toBe('foobar.com')
  })
})

describe('normalizeMachineToken', () => {
  it('snake-casing pra ASCII safe', () => {
    expect(normalizeMachineToken('Some Role!')).toBe('some-role')
    expect(normalizeMachineToken('admin@x')).toBe('admin-x')
  })

  it('input só com caracteres especiais vira vazio (review L-1)', () => {
    expect(normalizeMachineToken('!!!')).toBe('')
    expect(normalizeMachineToken('  ')).toBe('')
    expect(normalizeMachineToken('@@@')).toBe('')
  })
})

describe('matchDomainRule', () => {
  it('match exato', () => {
    const rule = {
      label: 'X',
      group: 'g',
      approverEmail: '',
      apiProducts: ['p1'],
      apiSlugs: [],
      enabled: true,
      notes: '',
    }
    expect(matchDomainRule('cyrextech.net', { 'cyrextech.net': rule })).toBe(rule)
  })

  it('wildcard suffix', () => {
    const rule = {
      label: 'X',
      group: 'g',
      approverEmail: '',
      apiProducts: [],
      apiSlugs: [],
      enabled: true,
      notes: '',
    }
    expect(matchDomainRule('sub.example.com', { '*.example.com': rule })).toBe(rule)
  })

  it('ignora regra disabled', () => {
    const rule = {
      label: 'X',
      group: 'g',
      approverEmail: '',
      apiProducts: [],
      apiSlugs: [],
      enabled: false,
      notes: '',
    }
    expect(matchDomainRule('cyrextech.net', { 'cyrextech.net': rule })).toBeNull()
  })

  it('retorna null para domain vazio', () => {
    expect(matchDomainRule('', {})).toBeNull()
  })
})

describe('resolveForUser', () => {
  const baseUser = { id: 'u1', email: 'user@cyrextech.net', roles: [] }

  it('administrator bypassa tudo', () => {
    const cfg = defaultPartnerAccessConfig()
    const access = resolveForUser(
      { ...baseUser, roles: ['administrator'] },
      cfg,
      ['p1', 'p2'],
      ['s1'],
    )
    expect(access.bypass).toBe(true)
    expect(access.allowedProducts).toEqual(['p1', 'p2'])
    expect(access.allowedApiSlugs).toEqual(['s1'])
    expect(access.message).toMatch(/Administrador/)
  })

  it('filtering desabilitado libera tudo', () => {
    const cfg = defaultPartnerAccessConfig()
    cfg.access.enabled = false
    const access = resolveForUser(baseUser, cfg, ['p1'], ['s1'])
    expect(access.bypass).toBe(false)
    expect(access.allowedProducts).toEqual(['p1'])
    expect(access.message).toMatch(/filtro contratual ainda nao foi ativado/)
  })

  it('aplica domain rule', () => {
    const cfg = withDomains({
      'cyrextech.net': {
        label: 'Cyrex',
        group: 'cyrex',
        approverEmail: 'a@dasa.com.br',
        apiProducts: ['token-service-product'],
        apiSlugs: ['token-service'],
        enabled: true,
        notes: '',
      },
    })
    const access = resolveForUser(
      baseUser,
      cfg,
      ['token-service-product', 'resultados-product'],
      ['token-service'],
    )
    expect(access.allowedProducts).toEqual(['token-service-product'])
    expect(access.allowedApiSlugs).toEqual(['token-service'])
    expect(access.partnerLabel).toBe('Cyrex')
    expect(access.approverEmail).toBe('a@dasa.com.br')
    expect(access.matchedRules).toEqual(['Cyrex'])
    expect(access.message).toMatch(/Catalogo filtrado/)
  })

  it('intersect com available — não vaza products que nem existem em Apigee', () => {
    const cfg = withDomains({
      'cyrextech.net': {
        label: 'Cyrex',
        group: 'cyrex',
        approverEmail: '',
        apiProducts: ['ghost-product', 'token-service-product'],
        apiSlugs: [],
        enabled: true,
        notes: '',
      },
    })
    const access = resolveForUser(
      baseUser,
      cfg,
      ['token-service-product'],
      [],
    )
    expect(access.allowedProducts).toEqual(['token-service-product'])
  })

  it('fallbackMode=public libera tudo quando sem match', () => {
    const cfg = defaultPartnerAccessConfig()
    cfg.access.fallbackMode = 'public'
    const access = resolveForUser(baseUser, cfg, ['p1', 'p2'], [])
    expect(access.allowedProducts).toEqual(['p1', 'p2'])
    expect(access.message).toMatch(/products publicos/)
  })

  it('fallbackMode=deny sem match libera nada', () => {
    const cfg = defaultPartnerAccessConfig()
    const access = resolveForUser(baseUser, cfg, ['p1'], [])
    expect(access.allowedProducts).toEqual([])
    expect(access.message).toMatch(/nenhuma API contratual liberada/)
  })

  it('role rule aplica', () => {
    const cfg = defaultPartnerAccessConfig()
    cfg.roles = {
      'parceiro-vinc': {
        label: 'Parceiro VINC',
        group: 'vinc',
        approverEmail: '',
        apiProducts: ['vinc-interop-api-exams-product'],
        apiSlugs: [],
        enabled: true,
        notes: '',
      },
    }
    const access = resolveForUser(
      { ...baseUser, roles: ['Parceiro VINC'] }, // mixed case maps via normalizeMachineToken
      cfg,
      ['vinc-interop-api-exams-product'],
      [],
    )
    expect(access.allowedProducts).toEqual(['vinc-interop-api-exams-product'])
    expect(access.matchedRules).toContain('Parceiro VINC')
  })

  it('intersect com array vazio — usuário sem roles nem domain rules vê nada', () => {
    const cfg = defaultPartnerAccessConfig()
    const access = resolveForUser(
      { ...baseUser, email: 'nobody@unknown.com' },
      cfg,
      ['p1', 'p2'],
      ['s1'],
    )
    expect(access.allowedProducts).toEqual([])
    expect(access.allowedApiSlugs).toEqual([])
  })
})
