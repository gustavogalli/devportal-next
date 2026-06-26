import { createHash } from 'node:crypto'
import { stableChecksum, type CredentialSnapshotInput } from './store'

// Redação de credencial para auditoria: a chave de consumo (consumerKey) nunca
// é persistida em claro num snapshot de auditoria — vira um hash sha256 + um
// preview parcial. O segredo (consumerSecret) jamais entra aqui. Espelha o
// payload seguro do engine de sincronização de plataforma.

/** Credencial de entrada (forma do Apigee/appsService), sem o segredo. */
export type RawCredential = {
  consumerKey: string
  appId: string
  appName: string
  developerId: string
  status: string
  apiProducts?: string[] | null
  /** Unix seconds (já normalizado por appsService) ou nulo/sentinela. */
  expiresAt?: number | null
}

/** Payload seguro de credencial (sem chave crua nem segredo). */
export type SafeCredentialPayload = {
  appId: string
  appName: string
  developerId: string
  consumerKeyHash: string
  consumerKeyPreview: string
  status: string
  apiProducts: string[]
  expiresAt: number | null
}

function hashConsumerKey(consumerKey: string): string {
  return createHash('sha256').update(consumerKey).digest('hex')
}

/** Preview parcial: 4 primeiros…4 últimos. Chaves curtas (≤8) ficam mascaradas. */
function previewConsumerKey(consumerKey: string): string {
  if (consumerKey.length <= 8) return '…'
  return `${consumerKey.slice(0, 4)}…${consumerKey.slice(-4)}`
}

/** Unix seconds positivo, ou null (sentinela -1, 0, ausente ou não-finito). */
function coerceExpiresAt(expiresAt: number | null | undefined): number | null {
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0) return null
  return Math.floor(expiresAt)
}

export function safeCredentialPayload(cred: RawCredential): SafeCredentialPayload {
  return {
    appId: cred.appId,
    appName: cred.appName,
    developerId: cred.developerId,
    consumerKeyHash: hashConsumerKey(cred.consumerKey),
    consumerKeyPreview: previewConsumerKey(cred.consumerKey),
    status: cred.status,
    apiProducts: cred.apiProducts ?? [],
    expiresAt: coerceExpiresAt(cred.expiresAt),
  }
}

/** Monta o input de persistência (store) a partir do payload seguro. */
export function credentialSnapshotInput(cred: RawCredential, source: string): CredentialSnapshotInput {
  const safe = safeCredentialPayload(cred)
  return {
    consumerKeyHash: safe.consumerKeyHash,
    payloadChecksum: stableChecksum(safe),
    snapshotPayload: safe,
    source,
    appId: safe.appId,
    appName: safe.appName,
    developerId: safe.developerId,
    status: safe.status,
    expiresAt: safe.expiresAt,
  }
}
