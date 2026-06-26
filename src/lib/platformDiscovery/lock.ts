// Lock cooperativo in-memory com TTL. Adequado para a VM HML single-process
// (systemd timer + 1 processo Node). Multi-instância exigiria lock distribuído
// (advisory lock no Cloud SQL ou Redis) — fora do escopo HML atual.

type LockEntry = { token: number; expiresAt: number }

const locks = new Map<string, LockEntry>()
let seq = 0

export type LockHandle = {
  name: string
  token: number
  release: () => void
}

export type AcquireLockOptions = {
  ttlMs?: number
  now?: () => number
}

/**
 * Tenta adquirir o lock `name`. Retorna um handle se livre (ou se o lock
 * anterior expirou pelo TTL); `null` se ainda está travado. O `release` só
 * remove o lock se ainda for o dono (token), evitando liberar um lock retomado.
 */
export function acquireLock(name: string, options: AcquireLockOptions = {}): LockHandle | null {
  const ttlMs = options.ttlMs ?? 300_000
  const now = options.now ?? (() => Date.now())
  const t = now()
  const current = locks.get(name)
  if (current && current.expiresAt > t) return null
  const token = ++seq
  locks.set(name, { token, expiresAt: t + ttlMs })
  let released = false
  return {
    name,
    token,
    release: () => {
      if (released) return
      released = true
      const entry = locks.get(name)
      if (entry && entry.token === token) locks.delete(name)
    },
  }
}

/**
 * Executa `fn` sob o lock `name`. Se não conseguir adquirir, retorna
 * `{ acquired: false }` sem rodar `fn`. Libera o lock no finally.
 */
export async function withLock<T>(
  name: string,
  options: AcquireLockOptions,
  fn: () => Promise<T>,
): Promise<{ acquired: true; result: T } | { acquired: false }> {
  const handle = acquireLock(name, options)
  if (!handle) return { acquired: false }
  try {
    return { acquired: true, result: await fn() }
  } finally {
    handle.release()
  }
}

export function __resetLocksForTests(): void {
  locks.clear()
  seq = 0
}
