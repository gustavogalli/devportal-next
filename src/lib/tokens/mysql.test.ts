import { describe, expect, it, vi } from 'vitest'
import { MysqlTokenStore } from './mysql'

// Mock surface mínima da Drizzle MySql2Database para tests sem MySQL real.
// Validamos que MysqlTokenStore chama a chain (insert/select/update/delete)
// com os argumentos certos.

function makeDbMock(opts: {
  insertResult?: unknown
  selectRows?: unknown[]
  updateResult?: unknown
  deleteResult?: unknown
} = {}) {
  const insertResult = opts.insertResult ?? [{ insertId: 42 }]
  const updateResult = opts.updateResult ?? [{ affectedRows: 1 }]
  const deleteResult = opts.deleteResult ?? [{ affectedRows: 3 }]
  const selectRows = opts.selectRows ?? []

  const calls: { method: string; args: unknown[] }[] = []

  const valuesFn = vi.fn().mockImplementation(async (vals) => {
    calls.push({ method: 'values', args: [vals] })
    return insertResult
  })

  const whereFn = vi.fn()
  const limitFn = vi.fn().mockResolvedValue(selectRows)

  const fromFn = vi.fn().mockReturnValue({ where: whereFn })
  whereFn.mockReturnValue({ limit: limitFn })
  // Para update/delete .where retorna promise diretamente
  const whereForUpdate = vi.fn().mockResolvedValue(updateResult)
  const setFn = vi.fn().mockReturnValue({ where: whereForUpdate })
  const whereForDelete = vi.fn().mockResolvedValue(deleteResult)

  const db = {
    insert: vi.fn().mockReturnValue({ values: valuesFn }),
    select: vi.fn().mockReturnValue({ from: fromFn }),
    update: vi.fn().mockReturnValue({ set: setFn }),
    delete: vi.fn().mockReturnValue({ where: whereForDelete }),
  } as const

  return {
    db,
    calls,
    valuesFn,
    whereFn,
    limitFn,
    setFn,
    whereForUpdate,
    whereForDelete,
  }
}

describe('MysqlTokenStore (Wave 11.1.1)', () => {
  const future = new Date('2026-06-16T13:00:00Z')
  const now = new Date('2026-06-16T12:00:00Z')

  describe('insert()', () => {
    it('chama db.insert + values com row correta e retorna tokenId do insertId', async () => {
      const m = makeDbMock({ insertResult: [{ insertId: 123 }] })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)

      const r = await store.insert({
        userId: '6ce02db2-974f-4182-a2c4-f7da96a20145',
        purpose: 'email_verify',
        tokenHash: 'abc',
        expiresAt: future,
      })

      expect(r.tokenId).toBe('123')
      expect(m.db.insert).toHaveBeenCalledTimes(1)
      expect(m.valuesFn).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: '6ce02db2-974f-4182-a2c4-f7da96a20145',
          purpose: 'email_verify',
          tokenHash: 'abc',
          expiresAt: future,
        }),
      )
    })

    it('aceita identificador uuid (não-numérico) no userId', async () => {
      const m = makeDbMock({ insertResult: [{ insertId: 9 }] })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.insert({
        userId: 'abc-uuid-xyz',
        purpose: 'email_verify',
        tokenHash: 'h',
        expiresAt: future,
      })
      expect(r.tokenId).toBe('9')
      expect(m.valuesFn).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'abc-uuid-xyz' }),
      )
    })

    it('rejeita userId vazio', async () => {
      const m = makeDbMock()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      await expect(
        store.insert({
          userId: '',
          purpose: 'email_verify',
          tokenHash: 'h',
          expiresAt: future,
        }),
      ).rejects.toThrow(/userId is required/)
    })

    it('lança quando insertId ausente no result', async () => {
      const m = makeDbMock({ insertResult: [{}] })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      await expect(
        store.insert({
          userId: '5',
          purpose: 'email_verify',
          tokenHash: 'h',
          expiresAt: future,
        }),
      ).rejects.toThrow(/insertId/)
    })
  })

  describe('findValid()', () => {
    it('retorna null quando nenhum row', async () => {
      const m = makeDbMock({ selectRows: [] })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.findValid({
        purpose: 'email_verify',
        tokenHash: 'h',
        now,
      })
      expect(r).toBeNull()
    })

    it('retorna null quando row.usedAt !== null', async () => {
      const m = makeDbMock({
        selectRows: [
          { id: 1, userId: 5, usedAt: new Date(), expiresAt: future },
        ],
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.findValid({
        purpose: 'email_verify',
        tokenHash: 'h',
        now,
      })
      expect(r).toBeNull()
    })

    it('retorna null quando expirado', async () => {
      const past = new Date('2026-06-16T11:00:00Z')
      const m = makeDbMock({
        selectRows: [{ id: 1, userId: 5, usedAt: null, expiresAt: past }],
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.findValid({
        purpose: 'email_verify',
        tokenHash: 'h',
        now,
      })
      expect(r).toBeNull()
    })

    it('retorna {tokenId, userId} quando válido', async () => {
      const m = makeDbMock({
        selectRows: [{ id: 7, userId: 5, usedAt: null, expiresAt: future }],
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.findValid({
        purpose: 'email_verify',
        tokenHash: 'h',
        now,
      })
      expect(r).toEqual({ tokenId: '7', userId: '5' })
    })
  })

  describe('markUsed()', () => {
    it('retorna true quando affectedRows=1 (primeiro consumer)', async () => {
      const m = makeDbMock({ updateResult: [{ affectedRows: 1 }] })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.markUsed('42', new Date())
      expect(r).toBe(true)
    })

    it('retorna false quando affectedRows=0 (race perdido OU já usado)', async () => {
      const m = makeDbMock({ updateResult: [{ affectedRows: 0 }] })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.markUsed('42', new Date())
      expect(r).toBe(false)
    })

    it('retorna false em tokenId não-numérico', async () => {
      const m = makeDbMock()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.markUsed('abc', new Date())
      expect(r).toBe(false)
      expect(m.db.update).not.toHaveBeenCalled()
    })
  })

  describe('deleteExpired()', () => {
    it('retorna affectedRows do delete', async () => {
      const m = makeDbMock({ deleteResult: [{ affectedRows: 5 }] })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.deleteExpired(now)
      expect(r).toBe(5)
    })

    it('retorna 0 quando affectedRows ausente', async () => {
      const m = makeDbMock({ deleteResult: [{}] })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = new MysqlTokenStore(m.db as any)
      const r = await store.deleteExpired(now)
      expect(r).toBe(0)
    })
  })
})
