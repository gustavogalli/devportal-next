import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { credentialSnapshotInput, safeCredentialPayload } from './credentialPayload'
import { stableChecksum } from './store'

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')

describe('safeCredentialPayload', () => {
  const base = {
    consumerKey: 'AbCdEf1234567890ZyXwVu',
    appId: 'app-123',
    appName: 'minha-app',
    developerId: 'dev-9',
    status: 'approved',
    apiProducts: ['produto-a', 'produto-b'],
    expiresAt: 1_900_000_000,
  }

  it('substitui o consumerKey por hash sha256 e nunca expõe a chave crua', () => {
    const safe = safeCredentialPayload(base)
    expect(safe.consumerKeyHash).toBe(sha256(base.consumerKey))
    expect(safe.consumerKeyHash).toHaveLength(64)
    expect(JSON.stringify(safe)).not.toContain(base.consumerKey)
    // Nem o segredo nem a chave crua aparecem no objeto seguro.
    expect(safe).not.toHaveProperty('consumerKey')
    expect(safe).not.toHaveProperty('consumerSecret')
  })

  it('gera um preview parcial (4 primeiros…4 últimos) para chaves longas', () => {
    const safe = safeCredentialPayload(base)
    expect(safe.consumerKeyPreview).toBe('AbCd…XwVu')
  })

  it('mascara totalmente chaves curtas (sem revelar a chave inteira)', () => {
    const safe = safeCredentialPayload({ ...base, consumerKey: 'abc' })
    expect(safe.consumerKeyPreview).not.toContain('abc')
    expect(safe.consumerKeyPreview).toBe('…')
  })

  it('mantém os campos seguros e default de apiProducts', () => {
    const safe = safeCredentialPayload({ ...base, apiProducts: undefined })
    expect(safe).toMatchObject({
      appId: 'app-123',
      appName: 'minha-app',
      developerId: 'dev-9',
      status: 'approved',
      apiProducts: [],
      expiresAt: 1_900_000_000,
    })
  })

  it('coage expiresAt: ≤0 / não-finito → null', () => {
    expect(safeCredentialPayload({ ...base, expiresAt: -1 }).expiresAt).toBeNull()
    expect(safeCredentialPayload({ ...base, expiresAt: 0 }).expiresAt).toBeNull()
    expect(safeCredentialPayload({ ...base, expiresAt: null }).expiresAt).toBeNull()
    expect(safeCredentialPayload({ ...base, expiresAt: undefined }).expiresAt).toBeNull()
  })
})

describe('credentialSnapshotInput', () => {
  const cred = {
    consumerKey: 'KEY-aaaa-bbbb-cccc-dddd',
    appId: 'app-1',
    appName: 'app-um',
    developerId: 'dev-1',
    status: 'approved',
    apiProducts: ['p1'],
    expiresAt: 1_800_000_000,
  }

  it('monta o CredentialSnapshotInput com checksum estável do payload seguro', () => {
    const input = credentialSnapshotInput(cred, 'cron')
    const safe = safeCredentialPayload(cred)
    expect(input.consumerKeyHash).toBe(safe.consumerKeyHash)
    expect(input.payloadChecksum).toBe(stableChecksum(safe))
    expect(input.snapshotPayload).toEqual(safe)
    expect(input).toMatchObject({
      source: 'cron',
      appId: 'app-1',
      appName: 'app-um',
      developerId: 'dev-1',
      status: 'approved',
      expiresAt: 1_800_000_000,
    })
  })

  it('é determinístico: mesma credencial → mesmo checksum; status diferente → checksum diferente', () => {
    const a = credentialSnapshotInput(cred, 'cron')
    const b = credentialSnapshotInput(cred, 'admin')
    expect(a.payloadChecksum).toBe(b.payloadChecksum) // source não entra no checksum do payload
    const c = credentialSnapshotInput({ ...cred, status: 'revoked' }, 'cron')
    expect(c.payloadChecksum).not.toBe(a.payloadChecksum)
  })

  it('o snapshotPayload nunca contém a chave crua', () => {
    const input = credentialSnapshotInput(cred, 'cron')
    expect(JSON.stringify(input.snapshotPayload)).not.toContain(cred.consumerKey)
  })
})
