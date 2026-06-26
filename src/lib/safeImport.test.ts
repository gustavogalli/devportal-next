import { describe, it, expect, vi } from 'vitest'
import { safeImport } from './safeImport'

describe('safeImport', () => {
  it('returns ok=true with the resolved module on success', async () => {
    const stubModule = { Page: () => null }
    const result = await safeImport(async () => stubModule)
    expect(result).toEqual({ ok: true, module: stubModule })
  })

  it('returns ok=false with the rejection reason on failure (no rethrow, no reload)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await safeImport(async () => {
      throw new Error('chunk fetch failed')
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toBe('chunk fetch failed')
    }
    expect(consoleSpy).toHaveBeenCalledWith('[safeImport]', 'chunk fetch failed')
    consoleSpy.mockRestore()
  })

  it('wraps non-Error throws in a real Error', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await safeImport(async () => {
      // simulate import() that rejects with a non-Error value (rare but real
      // in some bundlers/CDN paths). Wrap so eslint @typescript-eslint/only-throw-error
      // doesn't complain about the literal.
      return Promise.reject('raw string failure') as Promise<never>
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(Error)
      expect(result.error.message).toBe('raw string failure')
    }
    consoleSpy.mockRestore()
  })
})
