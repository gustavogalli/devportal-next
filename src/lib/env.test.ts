import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { __resetEnvForTests, getEnv } from './env'

// process.env.NODE_ENV é readonly em Node 22+ types — usamos um cast local
// só nestes testes para conseguir poke valores no env real do processo.
const mutableEnv = process.env as Record<string, string | undefined>

describe('getEnv (dev defaults)', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    __resetEnvForTests()
    for (const key of Object.keys(process.env)) {
      if (
        key.startsWith('AUTH_') ||
        key.startsWith('DRUPAL_') ||
        key.startsWith('APIGEE_') ||
        key.startsWith('SMTP_') ||
        key === 'LOG_LEVEL' ||
        key === 'GOOGLE_APPLICATION_CREDENTIALS'
      ) {
        delete mutableEnv[key]
      }
    }
    mutableEnv.NODE_ENV = 'development'
  })

  afterEach(() => {
    __resetEnvForTests()
    for (const key of Object.keys(mutableEnv)) delete mutableEnv[key]
    Object.assign(mutableEnv, originalEnv)
  })

  it('uses defaults in development without throwing', () => {
    const env = getEnv()
    expect(env.NODE_ENV).toBe('development')
    expect(env.APIGEE_API_BASE).toBe('https://apigee.googleapis.com/v1')
    expect(env.SMTP_PORT).toBe(587)
    expect(env.LOG_LEVEL).toBe('info')
    expect(env.AUTH_TRUST_HOST).toBe(true)
  })

  it('returns the same cached object on repeated calls', () => {
    const first = getEnv()
    const second = getEnv()
    expect(second).toBe(first)
  })

  it('throws a readable error when required env is malformed', () => {
    mutableEnv.SMTP_PORT = 'not-a-number'
    expect(() => getEnv()).toThrowError(/invalid configuration/)
  })

  // SEC-V2-08 fix (review 2026-06-16): AUTH_SECRET rotation
  it('aceita AUTH_SECRET como rotation list (comma-separated)', () => {
    mutableEnv.NODE_ENV = 'production'
    mutableEnv.AUTH_SECRET = `${'a'.repeat(32)},${'b'.repeat(32)}`
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_ENV = 'hml'
    const env = getEnv()
    expect(env.AUTH_SECRET).toContain(',')
  })

  it('nao exige DRUPAL_BASE_URL em producao HML', () => {
    mutableEnv.NODE_ENV = 'production'
    mutableEnv.AUTH_SECRET = 'x'.repeat(40)
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_ENV = 'hml'
    delete mutableEnv.DRUPAL_BASE_URL

    const env = getEnv()
    expect(env.NODE_ENV).toBe('production')
  })

  it('rejeita AUTH_SECRET com secret < 32 chars na lista', () => {
    mutableEnv.NODE_ENV = 'production'
    mutableEnv.AUTH_SECRET = `${'a'.repeat(32)},short`
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_ENV = 'hml'
    expect(() => getEnv()).toThrowError(/invalid configuration/)
  })

  it('rejeita AUTH_SECRET vazio em prod', () => {
    mutableEnv.NODE_ENV = 'production'
    mutableEnv.AUTH_SECRET = ''
    mutableEnv.APIGEE_ORG = 'prj-apigee-diag-hml'
    mutableEnv.APIGEE_ENV = 'hml'
    expect(() => getEnv()).toThrowError(/invalid configuration/)
  })

  it('rejeita Apigee fora de HML em prod', () => {
    mutableEnv.NODE_ENV = 'production'
    mutableEnv.AUTH_SECRET = 'x'.repeat(40)
    mutableEnv.APIGEE_ORG = 'fora-de-hml'
    mutableEnv.APIGEE_ENV = 'fora-de-hml'
    expect(() => getEnv()).toThrowError(/invalid configuration/)
  })

  it('expõe argon2 defaults OWASP', () => {
    const env = getEnv()
    expect(env.ARGON2_MEMORY_COST).toBe(19)
    expect(env.ARGON2_TIME_COST).toBe(2)
    expect(env.ARGON2_PARALLELISM).toBe(1)
  })
})
