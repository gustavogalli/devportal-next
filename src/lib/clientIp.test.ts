import { describe, expect, it } from 'vitest'
import { getClientIp } from './clientIp'

// O IP é chave de rate-limit/flood — precisa vir de fonte NÃO forjável pelo
// cliente. O Nginx seta `X-Real-IP` a partir de `$remote_addr` (não
// sobrescrevível); o 1º hop de `X-Forwarded-For` é o que o cliente mandou.

function reqWith(headers: Record<string, string>): Request {
  return new Request('http://localhost', { headers })
}

describe('getClientIp', () => {
  it('prefere X-Real-IP (fonte confiável do Nginx) ao X-Forwarded-For', () => {
    const req = reqWith({
      // XFF forjado pelo cliente — deve ser IGNORADO quando há X-Real-IP.
      'x-forwarded-for': '9.9.9.9, 203.0.113.7',
      'x-real-ip': '203.0.113.7',
    })
    expect(getClientIp(req)).toBe('203.0.113.7')
  })

  it('NÃO confia no 1º hop forjado do X-Forwarded-For quando há X-Real-IP', () => {
    const spoofed = reqWith({
      'x-forwarded-for': '1.2.3.4', // valor controlado pelo atacante
      'x-real-ip': '198.51.100.22',
    })
    expect(getClientIp(spoofed)).not.toBe('1.2.3.4')
    expect(getClientIp(spoofed)).toBe('198.51.100.22')
  })

  it('cai para o 1º hop do X-Forwarded-For quando não há X-Real-IP (dev/test sem Nginx)', () => {
    expect(getClientIp(reqWith({ 'x-forwarded-for': '203.0.113.10, 10.0.0.1' }))).toBe(
      '203.0.113.10',
    )
  })

  it("retorna 'unknown' sem nenhum header de IP", () => {
    expect(getClientIp(reqWith({}))).toBe('unknown')
  })

  it('faz trim do valor de X-Real-IP', () => {
    expect(getClientIp(reqWith({ 'x-real-ip': '  203.0.113.5  ' }))).toBe('203.0.113.5')
  })
})
