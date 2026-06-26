import { describe, expect, it } from 'vitest'
import { reconcileCredentialSnapshots } from './credentialSync'
import { InMemoryPlatformAuditStore } from './store'

describe('reconcileCredentialSnapshots', () => {
  it('persiste um snapshot redigido por credencial da fonte', async () => {
    const auditStore = new InMemoryPlatformAuditStore()
    const summary = await reconcileCredentialSnapshots('cron', {
      auditStore,
      loadCredentials: async () => [
        {
          consumerKey: 'KEY-1111-2222-3333-4444',
          appId: 'app-1',
          appName: 'app-um',
          developerId: 'dev-1',
          status: 'approved',
          apiProducts: ['p1'],
          expiresAt: 1_800_000_000,
        },
      ],
    })
    expect(summary.credentialSnapshots).toBe(1)
    const payload = await auditStore.readPayload()
    expect(payload.credentialSnapshots).toHaveLength(1)
    const snap = payload.credentialSnapshots[0]
    expect(snap?.appId).toBe('app-1')
    // A chave crua nunca é persistida.
    expect(JSON.stringify(snap)).not.toContain('KEY-1111-2222-3333-4444')
  })

  it('faz upsert por consumerKeyHash (mesma credencial não duplica)', async () => {
    const auditStore = new InMemoryPlatformAuditStore()
    const cred = {
      consumerKey: 'KEY-aaaa',
      appId: 'app-1',
      appName: 'app-um',
      developerId: 'dev-1',
      status: 'approved',
      expiresAt: null,
    }
    const loadCredentials = async () => [cred]
    await reconcileCredentialSnapshots('cron', { auditStore, loadCredentials })
    await reconcileCredentialSnapshots('admin', { auditStore, loadCredentials })
    expect((await auditStore.readPayload()).credentialSnapshots).toHaveLength(1)
  })

  it('default sem fonte → 0 snapshots (enumeração Apigee gated)', async () => {
    const auditStore = new InMemoryPlatformAuditStore()
    const summary = await reconcileCredentialSnapshots('cron', { auditStore })
    expect(summary.credentialSnapshots).toBe(0)
  })
})
