import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  AdminSettingsStoreError,
  InMemoryAdminSettingsStore,
  __setAdminSettingsStoreForTests,
  defaultAccountApprovalSettings,
  loadAccountApprovalSettings,
  saveAccountApprovalSettings,
} from './adminSettingsStore'

describe('adminSettingsStore', () => {
  beforeEach(() => {
    __setAdminSettingsStoreForTests(new InMemoryAdminSettingsStore())
  })
  afterEach(() => {
    __setAdminSettingsStoreForTests(null)
  })

  it('defaults: admin_only + verifyMail + notify', () => {
    expect(defaultAccountApprovalSettings()).toEqual({
      registrationMode: 'admin_only',
      verifyMail: true,
      notifyRegisterAdminCreated: true,
    })
  })

  it('load devolve defaults antes de qualquer save', async () => {
    expect(await loadAccountApprovalSettings()).toEqual(defaultAccountApprovalSettings())
  })

  it('save persiste e load reflete o valor salvo', async () => {
    const saved = await saveAccountApprovalSettings(
      { registrationMode: 'visitors_admin_approval', verifyMail: false, notifyRegisterAdminCreated: false },
      'admin-1',
    )
    expect(saved.registrationMode).toBe('visitors_admin_approval')
    expect(await loadAccountApprovalSettings()).toEqual({
      registrationMode: 'visitors_admin_approval',
      verifyMail: false,
      notifyRegisterAdminCreated: false,
    })
  })

  it('save aplica defaults para campos ausentes (parcial)', async () => {
    const saved = await saveAccountApprovalSettings({ registrationMode: 'visitors' }, 'admin-1')
    expect(saved).toEqual({
      registrationMode: 'visitors',
      verifyMail: true,
      notifyRegisterAdminCreated: true,
    })
  })

  it('save com registrationMode inválido → 422 com erro de campo', async () => {
    await expect(
      saveAccountApprovalSettings({ registrationMode: 'qualquer' }, 'admin-1'),
    ).rejects.toMatchObject({
      name: 'AdminSettingsStoreError',
      statusCode: 422,
    })
    try {
      await saveAccountApprovalSettings({ registrationMode: 'qualquer' }, 'admin-1')
    } catch (err) {
      expect(err).toBeInstanceOf(AdminSettingsStoreError)
      expect((err as AdminSettingsStoreError).details).toHaveProperty('registrationMode')
    }
  })

  it('save com verifyMail não-boolean → 422', async () => {
    await expect(
      saveAccountApprovalSettings({ registrationMode: 'visitors', verifyMail: 'sim' }, 'admin-1'),
    ).rejects.toMatchObject({ statusCode: 422 })
  })
})
