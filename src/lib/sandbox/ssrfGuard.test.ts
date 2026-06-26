import { describe, expect, it } from 'vitest'
import { isPublicIp, isSandboxUrlAllowed, SANDBOX_ALLOWED_HOST_PATTERNS } from './ssrfGuard'

// Port fiel de `isSandboxUrlAllowed` + `isPublicIp` do Drupal
// (ReactPortalController.php:2445-2573). Diferenças intencionais de hardening
// documentadas no módulo: Node força HTTPS-only (Drupal aceitava http também).
//
// O resolver DNS é injetável (`opts.lookup`) para tornar os testes
// determinísticos/offline — em produção cai em `node:dns`.

const publicLookup = async () => ['34.160.12.34']
const privateLookup = async () => ['10.0.0.5']

/** Helper: só o booleano `allowed` (a maioria dos casos não checa pinnedIps). */
const allowed = async (url: string, opts?: Parameters<typeof isSandboxUrlAllowed>[1]) =>
  (await isSandboxUrlAllowed(url, opts)).allowed

describe('isPublicIp', () => {
  it('aceita IPv4 público', () => {
    expect(isPublicIp('34.160.12.34')).toBe(true)
    expect(isPublicIp('8.8.8.8')).toBe(true)
  })

  it('bloqueia IPv4 privado/reservado (RFC1918 + loopback + link-local + CGNAT)', () => {
    for (const ip of [
      '10.0.0.1',
      '172.16.5.4',
      '172.31.255.255',
      '192.168.1.1',
      '127.0.0.1',
      '169.254.1.1',
      '0.0.0.0',
      '100.64.0.1',
      '192.0.1.1', // 192.0.0/23 IETF
      '224.0.0.1',
      '240.0.0.1',
      '255.255.255.255',
    ]) {
      expect(isPublicIp(ip), ip).toBe(false)
    }
  })

  it('bloqueia IPv6 loopback/ULA/link-local/IPv4-mapped privado', () => {
    expect(isPublicIp('::1')).toBe(false)
    expect(isPublicIp('::')).toBe(false)
    expect(isPublicIp('fc00::1')).toBe(false)
    expect(isPublicIp('fd12::1')).toBe(false)
    expect(isPublicIp('fe80::1')).toBe(false)
    expect(isPublicIp('::ffff:10.0.0.1')).toBe(false)
  })

  it('bloqueia IPv4-mapped na forma HEX normalizada por new URL (regressão HIGH-01)', () => {
    // new URL("https://[::ffff:127.0.0.1]") => hostname "[::ffff:7f00:1]"
    expect(isPublicIp('::ffff:7f00:1')).toBe(false) // 127.0.0.1 mapeado
    expect(isPublicIp('::ffff:a00:1')).toBe(false) // 10.0.0.1 mapeado
    expect(isPublicIp('::ffff:c0a8:101')).toBe(false) // 192.168.1.1 mapeado
  })

  it('aceita IPv6 público genuíno (incl. IPv4-mapped de IP público)', () => {
    expect(isPublicIp('2606:4700:4700::1111')).toBe(true) // Cloudflare DNS
    expect(isPublicIp('::ffff:34.160.12.34')).toBe(true) // 34.160.12.34 mapeado (público)
  })

  it('rejeita string não-IP', () => {
    expect(isPublicIp('nao-e-ip')).toBe(false)
    expect(isPublicIp('')).toBe(false)
  })
})

describe('isSandboxUrlAllowed', () => {
  it('inclui os 4 patterns do Drupal na allowlist default', () => {
    expect(SANDBOX_ALLOWED_HOST_PATTERNS).toEqual([
      '*.dasa.com.br',
      '*.googleapis.com',
      '*.apigee.net',
      '*.apigee.googleapis.com',
    ])
  })

  it('rejeita URL malformada e schemes não-http(s)', async () => {
    expect(await allowed('not-a-url')).toBe(false)
    expect(await allowed('ftp://host.dasa.com.br/x')).toBe(false)
    expect(await allowed('file:///etc/passwd')).toBe(false)
  })

  it('força HTTPS (hardening sobre o Drupal — bloqueia http)', async () => {
    expect(await allowed('http://api.dasa.com.br/x', { lookup: publicLookup })).toBe(false)
  })

  it('bloqueia localhost, *.localhost, *.local e hosts sem ponto', async () => {
    expect(await allowed('https://localhost/x')).toBe(false)
    expect(await allowed('https://foo.localhost/x')).toBe(false)
    expect(await allowed('https://servico.local/x')).toBe(false)
    expect(await allowed('https://intranet/x')).toBe(false)
  })

  it('permite host no allowlist que resolve para IP público e devolve pinnedIps', async () => {
    const check = await isSandboxUrlAllowed('https://api-gateway-01-hml.dasa.com.br/ping', {
      lookup: publicLookup,
    })
    expect(check.allowed).toBe(true)
    expect(check.pinnedIps).toEqual(['34.160.12.34'])
  })

  it('bloqueia host no allowlist que resolve para IP privado (anti DNS-rebinding)', async () => {
    expect(
      await allowed('https://api-gateway-01-hml.dasa.com.br/ping', { lookup: privateLookup }),
    ).toBe(false)
  })

  it('bloqueia se UM dos múltiplos IPs resolvidos for privado', async () => {
    expect(
      await allowed('https://api-gateway-01-hml.dasa.com.br/ping', {
        lookup: async () => ['34.160.12.34', '10.0.0.5'],
      }),
    ).toBe(false)
  })

  it('bloqueia host no allowlist que não resolve (NXDOMAIN / vazio)', async () => {
    expect(
      await allowed('https://api-gateway-01-hml.dasa.com.br/ping', { lookup: async () => [] }),
    ).toBe(false)
  })

  it('bloqueia host fora do allowlist antes de resolver DNS', async () => {
    let resolved = false
    const spyLookup = async () => {
      resolved = true
      return ['34.160.12.34']
    }
    expect(await allowed('https://evil.example.com/x', { lookup: spyLookup })).toBe(false)
    expect(resolved).toBe(false)
  })

  it('aceita os novos suffixes googleapis/apigee', async () => {
    expect(await allowed('https://x.googleapis.com/v1', { lookup: publicLookup })).toBe(true)
    expect(await allowed('https://proxy.apigee.net/v1', { lookup: publicLookup })).toBe(true)
    expect(
      await allowed('https://org-env.apigee.googleapis.com/v1', { lookup: publicLookup }),
    ).toBe(true)
  })

  it('bloqueia IP literal público fora do allowlist (allowlist vem antes do IP check)', async () => {
    expect(await allowed('https://34.160.12.34/x')).toBe(false)
  })

  it('aceita IP literal público quando presente em allowedHosts (registry host)', async () => {
    const check = await isSandboxUrlAllowed('https://34.160.12.34/x', {
      allowedHosts: ['34.160.12.34'],
    })
    expect(check.allowed).toBe(true)
    expect(check.pinnedIps).toEqual([]) // IP literal não precisa pinning
  })

  it('bloqueia IP literal privado mesmo em allowedHosts', async () => {
    expect(await allowed('https://10.0.0.1/x', { allowedHosts: ['10.0.0.1'] })).toBe(false)
  })

  it('aceita host de registry (allowedHosts) fora dos patterns, se resolver público', async () => {
    expect(
      await allowed('https://custom.partner.example.com/x', {
        allowedHosts: ['custom.partner.example.com'],
        lookup: publicLookup,
      }),
    ).toBe(true)
  })

  it('trata erro do resolver DNS como bloqueio', async () => {
    expect(
      await allowed('https://api-gateway-01-hml.dasa.com.br/ping', {
        lookup: async () => {
          throw new Error('ENOTFOUND')
        },
      }),
    ).toBe(false)
  })
})
