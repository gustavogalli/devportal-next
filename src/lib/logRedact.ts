// Helpers de redação para logs estruturados. Evita vazar PII / secret-like
// data no Cloud Logging onde greps multi-user podem cruzar contextos.

/**
 * Trunca strings sensíveis preservando o prefixo (para correlação visual)
 * e mascarando o resto. Ex: `truncateForLog('AbcDef12345', 4)` → `'AbcD****'`.
 *
 * Default `keep=4` é suficiente pra debugger reconhecer "qual key foi essa"
 * em logs próprios, sem revelar a string toda.
 *
 * SEC-02 fix (review 2026-06-16): quando value.length <= keep, preserva 1º char.
 * Antes mascarava completo ('****') — perdia correlação em audit log para
 * userIds curtos ('alice', 'bob', IDs numéricos). Defense-in-depth: a entropia
 * de 1 char isolado é baixa (~6 bits ASCII printable), aceitável vs trade-off
 * operacional de não conseguir correlacionar requests no Cloud Logging.
 */
export function truncateForLog(value: string, keep = 4): string {
  if (!value) return ''
  if (value.length <= keep) return `${value.slice(0, 1)}****`
  return `${value.slice(0, keep)}****`
}
