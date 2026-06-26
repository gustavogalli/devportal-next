import { describe, expect, it } from 'vitest'
import {
  buildSearchHref,
  isValidSearchKind,
  normalizeText,
  scoreFields,
  tokenize,
} from './ranking'

describe('normalizeText', () => {
  it('remove acentos e baixa caixa', () => {
    expect(normalizeText('Autenticação OAuth2')).toBe('autenticacao oauth2')
    expect(normalizeText('Coleção de Exámes')).toBe('colecao de exames')
  })

  it('colapsa pontuação/símbolos em espaço e apara', () => {
    expect(normalizeText('  FHIR/R4 — consent!  ')).toBe('fhir r4 consent')
  })

  it('é idempotente', () => {
    const once = normalizeText('Configuração — API')
    expect(normalizeText(once)).toBe(once)
  })
})

describe('tokenize', () => {
  it('quebra em tokens e ignora 1 caractere', () => {
    expect(tokenize('API de pagamento e X')).toEqual(['api', 'de', 'pagamento'])
  })

  it('string vazia/só-símbolos → []', () => {
    expect(tokenize('   ')).toEqual([])
    expect(tokenize('—/!')).toEqual([])
  })
})

describe('scoreFields', () => {
  it('título pontua mais que resumo (mesmo termo)', () => {
    const tokens = tokenize('pagamento')
    const noTitulo = scoreFields(tokens, { title: 'pagamento' })
    const noResumo = scoreFields(tokens, { summary: 'pagamento' })
    expect(noTitulo).toBeGreaterThan(noResumo)
  })

  it('casa ignorando acentos da query e do campo', () => {
    expect(scoreFields(tokenize('autenticacao'), { title: 'Autenticação' })).toBeGreaterThan(0)
    expect(scoreFields(tokenize('Autenticação'), { title: 'autenticacao' })).toBeGreaterThan(0)
  })

  it('AND: se um token não casa em nenhum campo → 0', () => {
    const tokens = tokenize('pagamento inexistente')
    expect(scoreFields(tokens, { title: 'API de pagamento', summary: 'cartões' })).toBe(0)
  })

  it('query vazia → 0', () => {
    expect(scoreFields([], { title: 'qualquer' })).toBe(0)
  })

  it('conta categorias com peso intermediário', () => {
    const tokens = tokenize('exames')
    expect(scoreFields(tokens, { categories: ['Exames', 'Saúde'] })).toBeGreaterThan(0)
  })

  it('limita ocorrências por campo (corpo repetido não domina)', () => {
    const tokens = tokenize('x')
    // 'x' tem 1 char → token vazio; usar termo real
    const many = scoreFields(tokenize('api'), { body: 'api '.repeat(100) })
    const few = scoreFields(tokenize('api'), { body: 'api api' })
    // capped: 100 ocorrências não valem 50× as 2 ocorrências
    expect(many).toBeLessThan(few * 10)
    expect(tokens).toEqual([])
  })
})

describe('isValidSearchKind', () => {
  it('aceita kinds conhecidos e rejeita o resto', () => {
    expect(isValidSearchKind('api')).toBe(true)
    expect(isValidSearchKind('doc')).toBe(true)
    expect(isValidSearchKind('xpto')).toBe(false)
    expect(isValidSearchKind(null)).toBe(false)
    expect(isValidSearchKind(123)).toBe(false)
  })
})

describe('buildSearchHref', () => {
  it('inclui só os parâmetros presentes (encoda)', () => {
    expect(buildSearchHref({ q: 'api pagamento' })).toBe('/search?q=api+pagamento')
    expect(buildSearchHref({ q: 'fhir', kind: 'doc' })).toBe('/search?q=fhir&kind=doc')
    expect(buildSearchHref({ q: 'fhir', category: 'Saúde' })).toBe(
      '/search?q=fhir&category=Sa%C3%BAde',
    )
  })

  it('omite kind/category nulos e q vazio', () => {
    expect(buildSearchHref({ q: 'fhir', kind: null, category: null })).toBe('/search?q=fhir')
    expect(buildSearchHref({ q: '' })).toBe('/search')
  })
})
