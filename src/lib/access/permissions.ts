// Bloco 3 (papéis & permissões) — catálogo de permissões do portal. Módulo
// client-safe (só constantes), reusado pelo store de papéis e pelas telas.
// As permissões descrevem capacidades do portal Node-owned; a atribuição de
// PAPÉIS a usuários continua vindo do store de usuários (parallel-run Drupal) —
// aqui governa-se quais permissões cada papel concede.

export type PermissionDef = { key: string; label: string; group: string }

export const PERMISSIONS: PermissionDef[] = [
  { key: 'content.view', label: 'Ver conteúdo (admin)', group: 'Conteúdo' },
  { key: 'content.create', label: 'Criar conteúdo', group: 'Conteúdo' },
  { key: 'content.edit', label: 'Editar conteúdo', group: 'Conteúdo' },
  { key: 'content.moderate', label: 'Moderar/publicar conteúdo', group: 'Conteúdo' },
  { key: 'content.delete', label: 'Excluir conteúdo', group: 'Conteúdo' },
  { key: 'taxonomy.manage', label: 'Gerenciar taxonomia', group: 'Taxonomia' },
  { key: 'catalog.manage', label: 'Gerenciar catálogo de APIs', group: 'Catálogo' },
  { key: 'catalog.publish', label: 'Publicar APIs', group: 'Catálogo' },
  { key: 'users.view', label: 'Ver usuários', group: 'Pessoas' },
  { key: 'users.approve', label: 'Aprovar/bloquear usuários', group: 'Pessoas' },
  { key: 'partner_access.manage', label: 'Gerenciar acesso de parceiros', group: 'Pessoas' },
  { key: 'roles.manage', label: 'Gerenciar papéis e permissões', group: 'Administração' },
  { key: 'extensions.manage', label: 'Gerenciar extensões/módulos', group: 'Administração' },
  { key: 'settings.manage', label: 'Editar configurações do portal', group: 'Administração' },
  { key: 'platform.sync', label: 'Executar discovery/sync da plataforma', group: 'Plataforma' },
]

export const PERMISSION_KEYS: readonly string[] = PERMISSIONS.map((p) => p.key)

/** Agrupa as permissões por `group`, preservando a ordem de declaração. */
export function permissionsByGroup(): { group: string; permissions: PermissionDef[] }[] {
  const groups: { group: string; permissions: PermissionDef[] }[] = []
  for (const perm of PERMISSIONS) {
    let bucket = groups.find((g) => g.group === perm.group)
    if (!bucket) {
      bucket = { group: perm.group, permissions: [] }
      groups.push(bucket)
    }
    bucket.permissions.push(perm)
  }
  return groups
}

export function isValidPermissionKey(key: string): boolean {
  return PERMISSION_KEYS.includes(key)
}
