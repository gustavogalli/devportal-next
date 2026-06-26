import { describe, expect, it } from 'vitest'
import {
  InMemoryOperationSnapshotStore,
  diffOperationFingerprints,
  fingerprintOperations,
  operationSetChecksum,
} from './operationSnapshotStore'

describe('fingerprintOperations', () => {
  it('usa operationId como chave e cai para METHOD path quando ausente', () => {
    const fps = fingerprintOperations([
      { method: 'get', path: '/users', operationId: 'listUsers' },
      { method: 'post', path: '/users', operationId: null },
    ])
    const keys = fps.map((f) => f.key)
    expect(keys).toContain('listUsers')
    expect(keys).toContain('POST /users')
  })

  it('é determinístico e ordenado por chave (estabilidade de checksum)', () => {
    const a = fingerprintOperations([
      { method: 'get', path: '/b', operationId: 'b' },
      { method: 'get', path: '/a', operationId: 'a' },
    ])
    const b = fingerprintOperations([
      { method: 'get', path: '/a', operationId: 'a' },
      { method: 'get', path: '/b', operationId: 'b' },
    ])
    expect(a).toEqual(b)
    expect(a.map((f) => f.key)).toEqual(['a', 'b'])
  })

  it('muda o checksum da operação quando o conteúdo muda', () => {
    const [before] = fingerprintOperations([{ method: 'get', path: '/x', operationId: 'x', deprecated: false }])
    const [after] = fingerprintOperations([{ method: 'get', path: '/x', operationId: 'x', deprecated: true }])
    expect(before?.checksum).not.toBe(after?.checksum)
  })
})

describe('operationSetChecksum', () => {
  it('independe da ordem dos fingerprints', () => {
    const x = operationSetChecksum([
      { key: 'a', checksum: '1' },
      { key: 'b', checksum: '2' },
    ])
    const y = operationSetChecksum([
      { key: 'b', checksum: '2' },
      { key: 'a', checksum: '1' },
    ])
    expect(x).toBe(y)
  })
})

describe('diffOperationFingerprints', () => {
  it('detecta added / removed / changed', () => {
    const prev = [
      { key: 'a', checksum: '1' },
      { key: 'b', checksum: '2' },
      { key: 'c', checksum: '3' },
    ]
    const curr = [
      { key: 'a', checksum: '1' }, // igual
      { key: 'b', checksum: '99' }, // changed
      { key: 'd', checksum: '4' }, // added
    ]
    const diff = diffOperationFingerprints(prev, curr)
    expect(diff.added).toEqual(['d'])
    expect(diff.removed).toEqual(['c'])
    expect(diff.changed).toEqual(['b'])
  })

  it('sem snapshot anterior, tudo é added', () => {
    const diff = diffOperationFingerprints([], [{ key: 'a', checksum: '1' }])
    expect(diff.added).toEqual(['a'])
    expect(diff.removed).toEqual([])
    expect(diff.changed).toEqual([])
  })
})

describe('InMemoryOperationSnapshotStore', () => {
  it('retorna null quando não há snapshot', async () => {
    const store = new InMemoryOperationSnapshotStore()
    expect(await store.getOperationSnapshot('api-x')).toBeNull()
  })

  it('faz round-trip e upsert por slug', async () => {
    const store = new InMemoryOperationSnapshotStore({ now: () => 1000 })
    await store.saveOperationSnapshot({
      slug: 'api-x',
      version: '1.0.0',
      checksum: 'aaa',
      operations: [{ key: 'a', checksum: '1' }],
    })
    const first = await store.getOperationSnapshot('api-x')
    expect(first).toMatchObject({ slug: 'api-x', version: '1.0.0', checksum: 'aaa', updatedAt: 1000 })

    await store.saveOperationSnapshot({
      slug: 'api-x',
      version: '2.0.0',
      checksum: 'bbb',
      operations: [{ key: 'a', checksum: '1' }, { key: 'b', checksum: '2' }],
    })
    const second = await store.getOperationSnapshot('api-x')
    expect(second?.version).toBe('2.0.0')
    expect(second?.operations).toHaveLength(2)
  })
})
