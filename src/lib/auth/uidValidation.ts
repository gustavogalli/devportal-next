// Phase 5 Wave 11.1.1 — F10/SEC-07 review fix.
//
// UID validation strict para evitar overlong inputs, case-folding e chars
// indesejados. Aceita 2 formatos válidos:
//
// 1. UUID v4 lowercase canonical: 36 chars `xxxxxxxx-xxxx-Mxxx-Nxxx-xxxxxxxxxxxx`
//    Drupal `users.uuid` segue esse padrão.
// 2. Drupal numeric uid (legacy, INT 1..2^31): 1-10 dígitos.
//
// Rejeita: chars maiúsculos em UUID (case-folding), espaços, `_`, control
// chars, path traversal patterns (`../`, `..`), strings > 36 chars.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const NUMERIC_UID_RE = /^[1-9][0-9]{0,9}$/

export function isValidUid(uid: string): boolean {
  if (typeof uid !== 'string' || uid.length === 0) return false
  if (uid.length > 36) return false
  return UUID_RE.test(uid) || NUMERIC_UID_RE.test(uid)
}
