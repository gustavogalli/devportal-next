// Validadores compartilhados — extraídos para evitar DRY violation entre routes.
// Wave 9.1 review DRY-NID: 3 routes redefiniam o mesmo regex.

/** Drupal SERIAL int — bounded ~2 bilhões = 10 dígitos. */
export const DRUPAL_NID_PATTERN = /^[0-9]{1,10}$/

/** App name / appNameOrId em Apigee — alfanum + ._- até 80 chars. */
export const APP_PATH_PATTERN = /^[a-zA-Z0-9._-]{1,80}$/

/** Apigee consumer key — opaque alphanum + _-. */
export const CONSUMER_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/

/** Catalog slug (lowercase, separadores limitados). */
export const SLUG_PATTERN = /^[a-z0-9._/-]{1,200}$/

/** Id de conteúdo editorial — UUID v4 ou slug-seed; casa a coluna varchar(64). */
export const CONTENT_ID_PATTERN = /^[a-zA-Z0-9-]{1,64}$/

export function isValidNid(value: string): boolean {
  return DRUPAL_NID_PATTERN.test(value)
}
export function isValidAppPath(value: string): boolean {
  return APP_PATH_PATTERN.test(value)
}
export function isValidConsumerKey(value: string): boolean {
  return CONSUMER_KEY_PATTERN.test(value)
}
export function isValidSlug(value: string): boolean {
  return SLUG_PATTERN.test(value)
}
export function isValidContentId(value: string): boolean {
  return CONTENT_ID_PATTERN.test(value)
}
