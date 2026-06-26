/**
 * Normaliza o nome de usuário antes de persistir/provisionar (hook user_presave):
 * se vazio ou com o prefixo técnico `email_registration_`, deriva da parte local
 * do email (lowercase, só `[a-z0-9._-]`, sem pontuação nas pontas). Espelha a
 * normalização do portal antes do sync da conta com o Apigee.
 */
export function normalizeUsername(accountName: string | null | undefined, email: string): string {
  const name = (accountName ?? '').trim()
  if (name && !name.startsWith('email_registration_')) return name
  const local = (email.split('@')[0] ?? '').toLowerCase()
  const cleaned = local.replace(/[^a-z0-9._-]+/g, '.').replace(/^[._-]+|[._-]+$/g, '')
  return cleaned || 'user'
}
