import { describe, expect, it } from 'vitest'
import {
  dateToUnix,
  unixToDate,
  rowToUser,
  resolvePortalState,
  portalStatusToDrupalStatus,
  toStateRow,
  groupRolesByUid,
} from './usersStore'

// Wave 11.1 unit tests do mapping/coercion. Integration tests real MySQL
// HML ficam para handoff Phase 6.1 quando Cloud SQL Proxy + credentials
// reais estiverem autorizados (Q-CLOUD-SQL-PROXY-AUTH).

describe('usersStore helpers (Wave 11.1)', () => {
  describe('unixToDate / dateToUnix', () => {
    it('round-trip preserva unix timestamp', () => {
      const original = 1750_000_000
      expect(dateToUnix(unixToDate(original))).toBe(original)
    })

    it('Drupal `created` field (int Unix) vira Date UTC', () => {
      const date = unixToDate(1750_000_000)
      expect(date).toBeInstanceOf(Date)
      expect(date.getTime()).toBe(1750_000_000 * 1000)
    })
  })

  describe('rowToUser', () => {
    const baseRow = {
      uid: 42,
      langcode: 'pt-br',
      preferredLangcode: 'pt-br',
      preferredAdminLangcode: null,
      name: 'alice.silva',
      pass: '$2y$10$abcdefg',
      mail: 'alice@dasa.com.br',
      timezone: 'America/Sao_Paulo',
      status: 1 as 1 | 0,
      created: 1750_000_000,
      changed: 1750_500_000,
      access: 1750_900_000,
      login: 1750_900_000,
      init: 'alice@dasa.com.br',
      defaultLangcode: 1,
      firstName: 'Alice',
      lastName: 'Silva',
    }

    it('user com status=1 vira active + emailVerified preenchido', () => {
      const user = rowToUser('42', 'uuid-alice', baseRow, ['authenticated', 'partner'])
      expect(user.id).toBe('uuid-alice')
      expect(user.email).toBe('alice@dasa.com.br')
      expect(user.status).toBe('active')
      expect(user.emailVerified).toBeInstanceOf(Date)
      expect(user.roles).toEqual(['authenticated', 'partner'])
      expect(user.passwordHash).toBe('$2y$10$abcdefg')
    })

    it('uid numérico e username (coluna name) ficam disponíveis para o shape de sessão', () => {
      const user = rowToUser('42', 'uuid-alice', baseRow, ['authenticated'])
      expect(user.uid).toBe(42)
      expect(user.username).toBe('alice.silva')
    })

    it('user com status=0 vira blocked + emailVerified null', () => {
      const user = rowToUser('42', 'uuid', { ...baseRow, status: 0 }, ['authenticated'])
      expect(user.status).toBe('blocked')
      expect(user.emailVerified).toBeNull()
    })

    it('fallback roles=[authenticated] quando lista vazia', () => {
      const user = rowToUser('42', 'uuid', baseRow, [])
      expect(user.roles).toEqual(['authenticated'])
    })

    it('email null vira string vazia (não crash)', () => {
      const user = rowToUser('42', 'uuid', { ...baseRow, mail: null }, [])
      expect(user.email).toBe('')
    })

    it('pass null vira string vazia (não auth possível)', () => {
      const user = rowToUser('42', 'uuid', { ...baseRow, pass: null }, [])
      expect(user.passwordHash).toBe('')
    })

    it('firstName/lastName lidos das colunas custom do DASA Drupal install', () => {
      const user = rowToUser('42', 'uuid', baseRow, [])
      expect(user.firstName).toBe('Alice')
      expect(user.lastName).toBe('Silva')
    })

    it('firstName/lastName null quando não preenchidos no Drupal', () => {
      const user = rowToUser('42', 'uuid', { ...baseRow, firstName: null, lastName: null }, [])
      expect(user.firstName).toBeNull()
      expect(user.lastName).toBeNull()
    })

    it('createdAt + updatedAt vêm de created/changed unix fields', () => {
      const user = rowToUser('42', 'uuid', baseRow, [])
      expect(user.createdAt.getTime()).toBe(1750_000_000 * 1000)
      expect(user.updatedAt.getTime()).toBe(1750_500_000 * 1000)
    })

    // A1 — estado do portal (devportal_user_state) sobrepõe o fallback Drupal.
    it('com state pending+email_verified: status=pending e emailVerified do state', () => {
      const user = rowToUser('42', 'uuid', { ...baseRow, status: 0 }, [], {
        portalStatus: 'pending',
        emailVerifiedAt: 1750_100_000,
      })
      expect(user.status).toBe('pending')
      expect(user.emailVerified?.getTime()).toBe(1750_100_000 * 1000)
    })

    it('com state pending sem email_verified: emailVerified null', () => {
      const user = rowToUser('42', 'uuid', { ...baseRow, status: 0 }, [], {
        portalStatus: 'pending',
        emailVerifiedAt: null,
      })
      expect(user.status).toBe('pending')
      expect(user.emailVerified).toBeNull()
    })

    it('state active sobrepõe status Drupal 0 (fonte de verdade é o portal)', () => {
      const user = rowToUser('42', 'uuid', { ...baseRow, status: 0 }, [], {
        portalStatus: 'active',
        emailVerifiedAt: 1750_100_000,
      })
      expect(user.status).toBe('active')
    })
  })

  describe('portalStatusToDrupalStatus', () => {
    it('active → 1; pending e blocked → 0', () => {
      expect(portalStatusToDrupalStatus('active')).toBe(1)
      expect(portalStatusToDrupalStatus('pending')).toBe(0)
      expect(portalStatusToDrupalStatus('blocked')).toBe(0)
    })
  })

  describe('resolvePortalState', () => {
    it('sem state (legado): status=1 → active+verificado', () => {
      const r = resolvePortalState({ drupalStatus: 1, created: 1750_000_000, state: null })
      expect(r.status).toBe('active')
      expect(r.emailVerified?.getTime()).toBe(1750_000_000 * 1000)
    })

    it('sem state (legado): status=0 → blocked + null', () => {
      const r = resolvePortalState({ drupalStatus: 0, created: 1750_000_000, state: null })
      expect(r.status).toBe('blocked')
      expect(r.emailVerified).toBeNull()
    })

    it('state com portal_status inválido cai no fallback Drupal', () => {
      const r = resolvePortalState({
        drupalStatus: 1,
        created: 1750_000_000,
        state: { portalStatus: 'lixo', emailVerifiedAt: 999 },
      })
      expect(r.status).toBe('active')
    })

    it('state válido tem precedência sobre o Drupal status', () => {
      const r = resolvePortalState({
        drupalStatus: 1,
        created: 1750_000_000,
        state: { portalStatus: 'blocked', emailVerifiedAt: null },
      })
      expect(r.status).toBe('blocked')
      expect(r.emailVerified).toBeNull()
    })
  })

  describe('toStateRow (normaliza LEFT JOIN)', () => {
    it('null ou portal_status null (sem linha) → null', () => {
      expect(toStateRow(null)).toBeNull()
      expect(toStateRow({ portalStatus: null, emailVerifiedAt: null })).toBeNull()
    })

    it('linha presente → PortalStateRow', () => {
      expect(toStateRow({ portalStatus: 'pending', emailVerifiedAt: 123 })).toEqual({
        portalStatus: 'pending',
        emailVerifiedAt: 123,
      })
    })
  })

  // Batch de papéis das listagens (listAll/listPendingApproval) — substitui o
  // loop serial N+1 por uma query única + agrupamento por uid.
  describe('groupRolesByUid', () => {
    it("inclui 'authenticated' para todo uid pedido, mesmo sem linhas", () => {
      const map = groupRolesByUid([1, 2], [])
      expect(map.get(1)).toEqual(['authenticated'])
      expect(map.get(2)).toEqual(['authenticated'])
    })

    it("agrupa papéis por uid com 'authenticated' primeiro (paridade com loadRolesForUid)", () => {
      const map = groupRolesByUid(
        [1, 2],
        [
          { entityId: 1, role: 'partner' },
          { entityId: 1, role: 'administrator' },
          { entityId: 2, role: 'partner' },
        ],
      )
      expect(map.get(1)).toEqual(['authenticated', 'partner', 'administrator'])
      expect(map.get(2)).toEqual(['authenticated', 'partner'])
    })

    it('ignora linhas de uid não solicitado (sem chave nova no mapa)', () => {
      const map = groupRolesByUid([1], [{ entityId: 9, role: 'x' }])
      expect(map.get(1)).toEqual(['authenticated'])
      expect(map.has(9)).toBe(false)
    })

    it('lista vazia de uids → mapa vazio', () => {
      expect(groupRolesByUid([], []).size).toBe(0)
    })
  })
})
