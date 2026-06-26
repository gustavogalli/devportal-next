import type { ResolvedAccess } from './resolver'

// Port de `publicPartnerAccessPayload` (PartnerAccessPolicyTrait.php:205-220).
// Strip de campos internos antes de mandar pro cliente:
// - `approverEmail` fica de fora (info interno, e-mail de aprovador não vaza).
// O resto mantém a chave/shape para o devportal-react legado consumir.

export type PublicAccessPayload = {
  enabled: boolean
  approvalEnabled: boolean
  emailNotificationsReady: boolean
  fallbackMode: 'deny' | 'public'
  bypass: boolean
  domain: string
  partnerLabel: string
  group: string
  matchedRules: string[]
  allowedProducts: string[]
  allowedApiSlugs: string[]
  message: string
}

export function toPublicPayload(access: ResolvedAccess): PublicAccessPayload {
  return {
    enabled: access.enabled,
    approvalEnabled: access.approvalEnabled,
    emailNotificationsReady: access.emailNotificationsReady,
    fallbackMode: access.fallbackMode,
    bypass: access.bypass,
    domain: access.domain,
    partnerLabel: access.partnerLabel,
    group: access.group,
    matchedRules: [...access.matchedRules],
    allowedProducts: [...access.allowedProducts],
    allowedApiSlugs: [...access.allowedApiSlugs],
    message: access.message,
  }
}
