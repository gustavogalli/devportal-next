import { getPlatformStateStore, type PlatformStateStore } from './store'

// Acessores tipados das STATE keys de discovery/auditoria sobre o KV store
// genérico (paridade com as STATE keys do portal):
//   - apigee_discovery_automation  (#18 config + #11 estado pós-run)
//   - apigee_discovery_registry    (#19 último snapshot de discovery)
//   - platform_audit_schema_ready  (#24 flag de schema migrado)

export const STATE_DISCOVERY_AUTOMATION = 'apigee_discovery_automation'
export const STATE_DISCOVERY_REGISTRY = 'apigee_discovery_registry'
export const STATE_AUDIT_SCHEMA_READY = 'platform_audit_schema_ready'

const DEFAULT_INTERVAL_SECONDS = 900

export type DiscoveryAutomationState = {
  enabled: boolean
  intervalSeconds: number
  lastQueuedAt: number | null
  lastRun: { at: number; checksum?: string; summary: unknown } | null
}

const DEFAULT_AUTOMATION_STATE: DiscoveryAutomationState = {
  enabled: false,
  intervalSeconds: DEFAULT_INTERVAL_SECONDS,
  lastQueuedAt: null,
  lastRun: null,
}

type Deps = { store?: PlatformStateStore }

function resolve(deps: Deps): PlatformStateStore {
  return deps.store ?? getPlatformStateStore()
}

/** Config + estado da automação de discovery (#18). */
export async function getDiscoveryAutomationState(deps: Deps = {}): Promise<DiscoveryAutomationState> {
  const store = resolve(deps)
  const saved = await store.get<Partial<DiscoveryAutomationState>>(STATE_DISCOVERY_AUTOMATION)
  return { ...DEFAULT_AUTOMATION_STATE, ...(saved ?? {}) }
}

export async function saveDiscoveryAutomationState(
  state: DiscoveryAutomationState,
  deps: Deps = {},
): Promise<void> {
  const store = resolve(deps)
  await store.ensureSchema()
  await store.set(STATE_DISCOVERY_AUTOMATION, state)
}

/**
 * Atualiza o estado de automação após um run (#11): carrega o atual, grava
 * `lastQueuedAt`/`lastRun` e devolve o novo estado.
 */
export async function updateDiscoveryAutomationAfterRun(
  input: { at: number; checksum?: string; summary: unknown },
  deps: Deps = {},
): Promise<DiscoveryAutomationState> {
  const current = await getDiscoveryAutomationState(deps)
  const next: DiscoveryAutomationState = {
    ...current,
    lastQueuedAt: input.at,
    lastRun: { at: input.at, checksum: input.checksum, summary: input.summary },
  }
  await saveDiscoveryAutomationState(next, deps)
  return next
}

/** Último snapshot de discovery (registry, #19). */
export async function getDiscoveryRegistry<T = unknown>(deps: Deps = {}): Promise<T | null> {
  return resolve(deps).get<T>(STATE_DISCOVERY_REGISTRY)
}

export async function saveDiscoveryRegistry<T>(snapshot: T, deps: Deps = {}): Promise<void> {
  const store = resolve(deps)
  await store.ensureSchema()
  await store.set(STATE_DISCOVERY_REGISTRY, snapshot)
}

/** Flag de schema de auditoria migrado (#24). */
export async function isPlatformAuditSchemaReady(deps: Deps = {}): Promise<boolean> {
  return (await resolve(deps).get<boolean>(STATE_AUDIT_SCHEMA_READY)) === true
}

export async function markPlatformAuditSchemaReady(deps: Deps = {}): Promise<void> {
  const store = resolve(deps)
  await store.ensureSchema()
  await store.set(STATE_AUDIT_SCHEMA_READY, true)
}
