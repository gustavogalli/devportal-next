import { credentialSnapshotInput, type RawCredential } from './credentialPayload'
import { getPlatformAuditStore, type PlatformAuditStore } from './store'

// Reconciliação de snapshots de credenciais: persiste, de forma redigida
// (consumerKey → hash/preview; segredo nunca entra), um snapshot por credencial
// descoberta. A fonte de credenciais é injetável; em runtime, a enumeração
// read-only do Apigee é gated (mesma política do discovery), então o default é
// vazio até a fonte ser plugada sob autorização do owner.

export type CredentialSyncSummary = { credentialSnapshots: number }

export type CredentialSyncDeps = {
  auditStore?: PlatformAuditStore
  /** Fonte de credenciais (read-only). Default: vazio (enumeração Apigee gated). */
  loadCredentials?: () => Promise<RawCredential[]>
}

async function defaultLoadCredentials(): Promise<RawCredential[]> {
  // A enumeração org-wide de developer apps/credentials no Apigee é uma leitura
  // gated (runtime). Sem fonte plugada, não há snapshots a persistir.
  return []
}

export async function reconcileCredentialSnapshots(
  source: string,
  deps: CredentialSyncDeps = {},
): Promise<CredentialSyncSummary> {
  const auditStore = deps.auditStore ?? getPlatformAuditStore()
  const loadCredentials = deps.loadCredentials ?? defaultLoadCredentials

  const credentials = await loadCredentials()
  let credentialSnapshots = 0
  for (const credential of credentials) {
    await auditStore.persistCredentialSnapshot(credentialSnapshotInput(credential, source))
    credentialSnapshots += 1
  }
  return { credentialSnapshots }
}
