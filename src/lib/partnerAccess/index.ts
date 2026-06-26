export {
  defaultPartnerAccessConfig,
  loadPartnerAccessConfig,
  partnerAccessConfigSchema,
  savePartnerAccessConfig,
  savePartnerAccessConfigDurable,
  hydratePartnerAccessFromStore,
  __resetPartnerAccessConfigForTests,
} from './config'
export type { PartnerAccessConfig, PartnerRule } from './config'

export {
  getPartnerAccessStore,
  partnerAccessDurabilityIsCloudSql,
  InMemoryPartnerAccessStore,
  __setPartnerAccessStoreForTests,
} from './store'
export type { PartnerAccessStore } from './store'

export {
  resolveForUser,
  matchDomainRule,
  extractEmailDomain,
  normalizeDomain,
  normalizeMachineToken,
} from './resolver'
export type { ResolvedAccess } from './resolver'

export { toPublicPayload } from './publicPayload'
export type { PublicAccessPayload } from './publicPayload'
