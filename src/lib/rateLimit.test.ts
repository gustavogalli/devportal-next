import { describe, expect, it } from 'vitest'
import { RateLimiter } from './rateLimit'

// Serviço de flood/rate-limit sliding-window. `now` é injetável para teste
// determinístico (sem relógio real).

const WINDOW = 60_000 // 1 min
const T0 = 1_000_000

describe('RateLimiter', () => {
  it('permite até o limite e bloqueia ao atingir', () => {
    const rl = new RateLimiter()
    // limite 3 na janela
    expect(rl.isAllowed('e', 3, WINDOW, 'ip', T0)).toBe(true)
    rl.register('e', WINDOW, 'ip', T0)
    rl.register('e', WINDOW, 'ip', T0)
    expect(rl.isAllowed('e', 3, WINDOW, 'ip', T0)).toBe(true) // 2 < 3
    rl.register('e', WINDOW, 'ip', T0)
    expect(rl.isAllowed('e', 3, WINDOW, 'ip', T0)).toBe(false) // 3 não é < 3
  })

  it('eventos fora da janela não contam (sliding window)', () => {
    const rl = new RateLimiter()
    rl.register('e', WINDOW, 'ip', T0)
    rl.register('e', WINDOW, 'ip', T0)
    rl.register('e', WINDOW, 'ip', T0)
    expect(rl.isAllowed('e', 3, WINDOW, 'ip', T0)).toBe(false)
    // avança além da janela → contadores antigos expiram
    const later = T0 + WINDOW + 1
    expect(rl.isAllowed('e', 3, WINDOW, 'ip', later)).toBe(true)
  })

  it('janela parcial: só os eventos dentro do lookback contam', () => {
    const rl = new RateLimiter()
    rl.register('e', WINDOW, 'ip', T0)
    rl.register('e', WINDOW, 'ip', T0 + 30_000)
    // em T0+WINDOW+1 o primeiro (T0) já saiu, o segundo (T0+30k) ainda conta
    expect(rl.isAllowed('e', 2, WINDOW, 'ip', T0 + WINDOW + 1)).toBe(true)
    rl.register('e', WINDOW, 'ip', T0 + WINDOW + 1)
    expect(rl.isAllowed('e', 2, WINDOW, 'ip', T0 + WINDOW + 1)).toBe(false) // 2 eventos vivos
  })

  it('clear zera o contador', () => {
    const rl = new RateLimiter()
    rl.register('e', WINDOW, 'ip', T0)
    rl.register('e', WINDOW, 'ip', T0)
    rl.register('e', WINDOW, 'ip', T0)
    expect(rl.isAllowed('e', 3, WINDOW, 'ip', T0)).toBe(false)
    rl.clear('e', 'ip')
    expect(rl.isAllowed('e', 3, WINDOW, 'ip', T0)).toBe(true)
  })

  it('identificadores diferentes são independentes', () => {
    const rl = new RateLimiter()
    rl.register('e', WINDOW, 'ipA', T0)
    rl.register('e', WINDOW, 'ipA', T0)
    rl.register('e', WINDOW, 'ipA', T0)
    expect(rl.isAllowed('e', 3, WINDOW, 'ipA', T0)).toBe(false)
    expect(rl.isAllowed('e', 3, WINDOW, 'ipB', T0)).toBe(true)
  })

  it('eventos diferentes são independentes', () => {
    const rl = new RateLimiter()
    rl.register('login_ip', WINDOW, 'ip', T0)
    rl.register('login_ip', WINDOW, 'ip', T0)
    rl.register('login_ip', WINDOW, 'ip', T0)
    expect(rl.isAllowed('login_ip', 3, WINDOW, 'ip', T0)).toBe(false)
    expect(rl.isAllowed('reset_ip', 3, WINDOW, 'ip', T0)).toBe(true)
  })

  it('limit 0 nunca permite', () => {
    const rl = new RateLimiter()
    expect(rl.isAllowed('e', 0, WINDOW, 'ip', T0)).toBe(false)
  })
})
