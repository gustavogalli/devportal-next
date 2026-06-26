import type { CurrentUser } from '../auth'
import type { PartnerAccessConfig, PartnerRule } from './config'

// Port direto de `resolvePartnerAccessForUser` do PartnerAccessPolicyTrait.php
// (linhas 135-203). Decide quais products/apiSlugs o usuário enxerga.
//
// Regras (mantidas idênticas ao PHP):
// 1. Se user tem role `administrator` → bypass (vê tudo).
// 2. Se `access.enabled === false` → bypass (filtro desabilitado).
// 3. Senão, para cada domain rule que bate (exato OU `*.suffix.com.br`) e
//    cada role rule habilitada → união de allowedProducts/Slugs.
// 4. Intersect com `availableProductIds`/`availableApiSlugs` (não dar acesso
//    a ID que nem existe).
// 5. Vazio + `fallbackMode === 'public'` → bypass (vê todos).
// 6. Vazio + `fallbackMode === 'deny'` → vê nada.

export type ResolvedAccess = {
  enabled: boolean
  approvalEnabled: boolean
  emailNotificationsReady: boolean
  fallbackMode: 'deny' | 'public'
  bypass: boolean
  domain: string
  partnerLabel: string
  group: string
  approverEmail: string
  matchedRules: string[]
  allowedProducts: string[]
  allowedApiSlugs: string[]
  message: string
}

export function extractEmailDomain(email: string): string {
  const lower = email.trim().toLowerCase()
  const at = lower.lastIndexOf('@')
  if (at < 0) return ''
  return normalizeDomain(lower.slice(at + 1))
}

export function normalizeDomain(input: string): string {
  let domain = input.trim().toLowerCase()
  domain = domain.replace(/[^a-z0-9.*-]+/g, '')
  domain = domain.replace(/^[.-]+|[.-]+$/g, '')
  if (!domain || !domain.includes('.')) return ''
  if (domain.startsWith('*') && !domain.startsWith('*.')) return ''
  return domain
}

export function normalizeMachineToken(input: string): string {
  const lower = input.trim().toLowerCase()
  return lower.replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '')
}

export function matchDomainRule(
  domain: string,
  rules: Record<string, PartnerRule>,
): PartnerRule | null {
  if (!domain) return null
  const exact = rules[domain]
  if (exact && exact.enabled) return exact
  for (const [pattern, rule] of Object.entries(rules)) {
    if (!rule.enabled || !pattern.startsWith('*.')) continue
    const suffix = pattern.slice(1) // ".example.com"
    if (domain.endsWith(suffix)) return rule
  }
  return null
}

function partnerAccessMessage(
  filteringEnabled: boolean,
  isAdmin: boolean,
  domainRule: PartnerRule | null,
  roleMatches: Record<string, PartnerRule>,
  fallbackMode: 'deny' | 'public',
): string {
  if (isAdmin) {
    return 'Administrador ve todos os produtos e APIs para operacao do portal.'
  }
  if (!filteringEnabled) {
    return 'Matriz dominio/contrato esta pronta, mas o filtro contratual ainda nao foi ativado.'
  }
  if (domainRule || Object.keys(roleMatches).length > 0) {
    return 'Catalogo filtrado pelos products/APIs contratados para o dominio ou grupo do usuario.'
  }
  return fallbackMode === 'public'
    ? 'Dominio sem regra especifica; exibindo products publicos enquanto a matriz nao estiver completa.'
    : 'Dominio sem contrato mapeado; nenhuma API contratual liberada para esta conta.'
}

export function resolveForUser(
  user: CurrentUser,
  config: PartnerAccessConfig,
  availableProductIds: string[],
  availableApiSlugs: string[],
): ResolvedAccess {
  const roles = user.roles ?? []
  const email = (user.email ?? '').trim().toLowerCase()
  const domain = extractEmailDomain(email)
  const domainRule = matchDomainRule(domain, config.domains)
  const roleMatches: Record<string, PartnerRule> = {}

  for (const role of roles) {
    const key = normalizeMachineToken(role)
    if (key && config.roles[key]?.enabled) {
      roleMatches[key] = config.roles[key]
    }
  }

  const isAdmin = roles.includes('administrator')
  const filteringEnabled = config.access.enabled
  let allowedProducts: string[] = []
  let allowedSlugs: string[] = []
  const matchedLabels: string[] = []
  let partnerLabel = ''
  let partnerGroup = ''
  let approver = ''

  const rulesToApply: PartnerRule[] = []
  if (domainRule) rulesToApply.push(domainRule)
  for (const rule of Object.values(roleMatches)) rulesToApply.push(rule)

  for (const rule of rulesToApply) {
    allowedProducts.push(...rule.apiProducts)
    allowedSlugs.push(...rule.apiSlugs)
    matchedLabels.push(rule.label)
    if (!partnerLabel) partnerLabel = rule.label
    if (!partnerGroup) partnerGroup = rule.group
    if (!approver) approver = rule.approverEmail
  }

  const availProdSet = new Set(availableProductIds)
  const availSlugSet = new Set(availableApiSlugs)
  allowedProducts = Array.from(new Set(allowedProducts)).filter((p) =>
    availProdSet.has(p),
  )
  allowedSlugs = Array.from(new Set(allowedSlugs)).filter((s) =>
    availSlugSet.has(s),
  )

  if (isAdmin || !filteringEnabled) {
    allowedProducts = [...availableProductIds]
    allowedSlugs = [...availableApiSlugs]
  } else if (
    allowedProducts.length === 0 &&
    allowedSlugs.length === 0 &&
    config.access.fallbackMode === 'public'
  ) {
    allowedProducts = [...availableProductIds]
    allowedSlugs = [...availableApiSlugs]
  }

  return {
    enabled: filteringEnabled,
    approvalEnabled: config.approval.enabled,
    emailNotificationsReady: config.approval.emailNotificationsReady,
    fallbackMode: config.access.fallbackMode,
    bypass: isAdmin,
    domain,
    partnerLabel,
    group: partnerGroup,
    approverEmail: approver,
    matchedRules: Array.from(new Set(matchedLabels)).filter((s) => s !== ''),
    allowedProducts,
    allowedApiSlugs: allowedSlugs,
    message: partnerAccessMessage(
      filteringEnabled,
      isAdmin,
      domainRule,
      roleMatches,
      config.access.fallbackMode,
    ),
  }
}
