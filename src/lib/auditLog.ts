// Structured audit log para ações admin — review Wave 9.1 AUDIT-LOG.
//
// Em prod (Phase 6+ VM/Cloud Run), stdout JSON é ingerido pelo Cloud Logging
// automaticamente. Ops pode filtrar por `audit:true` + `endpoint:` para
// trilha de auditoria de admin actions.
//
// Phase 2 Wave 11 (NextAuth) plugará isto com session real (não auth stub).

import { truncateForLog } from './logRedact'

export type AuditEvent = {
  endpoint: string
  action: 'read' | 'create' | 'update' | 'delete' | 'execute'
  userId: string
  requestId: string
  /** Sensible values redacted before logging. */
  resource?: string
  /** Sensible values redacted; do NOT pass PII / secrets here. */
  metadata?: Record<string, unknown>
}

export function auditLog(event: AuditEvent): void {
  // console.info em vez de console.log para distinguir level estruturado.
  // Cloud Logging Ops Agent ingere stdout direto.
  console.info(
    JSON.stringify({
      audit: true,
      level: 'info',
      timestamp: new Date().toISOString(),
      endpoint: event.endpoint,
      action: event.action,
      userId: truncateForLog(event.userId, 8),
      requestId: event.requestId,
      ...(event.resource ? { resource: event.resource } : {}),
      ...(event.metadata ? { metadata: event.metadata } : {}),
    }),
  )
}
