// Bloco 3 (extensões/módulos) — catálogo das capacidades do portal Node-owned,
// no estilo "Extend" do Drupal. Módulo client-safe (só constantes). Os metadados
// são estáticos; o estado habilitado/desabilitado é persistido pelo store
// (override). Módulos `core` não podem ser desabilitados.

export type ModuleDef = {
  machineName: string
  label: string
  description: string
  category: string
  /** Core = capacidade essencial, sempre habilitada (não desativável). */
  core: boolean
  defaultEnabled: boolean
}

export const MODULE_CATALOG: ModuleDef[] = [
  { machineName: 'catalog', label: 'Catálogo de APIs', description: 'Catálogo OpenAPI publicado no Apigee.', category: 'Conteúdo', core: true, defaultEnabled: true },
  { machineName: 'content', label: 'Conteúdo (CMS)', description: 'Páginas, posts, documentação e FAQ em Markdown.', category: 'Conteúdo', core: true, defaultEnabled: true },
  { machineName: 'taxonomy', label: 'Taxonomia', description: 'Vocabulários e termos hierárquicos (categorias).', category: 'Conteúdo', core: false, defaultEnabled: true },
  { machineName: 'workflow', label: 'Moderação & revisões', description: 'Fluxo Rascunho→Revisão→Publicado, revisões e agendamento.', category: 'Conteúdo', core: false, defaultEnabled: true },
  { machineName: 'sandbox', label: 'Sandbox (Try-it)', description: 'Console de testes das APIs com SSRF guard.', category: 'Desenvolvedor', core: false, defaultEnabled: true },
  { machineName: 'search', label: 'Busca avançada', description: 'Busca full-text de APIs, conteúdo e categorias com facetas.', category: 'Desenvolvedor', core: false, defaultEnabled: true },
  { machineName: 'partner_access', label: 'Acesso de parceiros', description: 'Matriz domínio/grupo e aprovação de cadastros.', category: 'Pessoas', core: false, defaultEnabled: true },
  { machineName: 'roles', label: 'Papéis & permissões', description: 'Definições de papéis e permissões do portal.', category: 'Administração', core: true, defaultEnabled: true },
  { machineName: 'platform_sync', label: 'Platform Sync', description: 'Discovery do Apigee, drift e quality gates.', category: 'Plataforma', core: false, defaultEnabled: true },
]

export const MODULE_NAMES: readonly string[] = MODULE_CATALOG.map((m) => m.machineName)

export function isValidModuleName(name: string): boolean {
  return MODULE_NAMES.includes(name)
}

export function getModuleDef(name: string): ModuleDef | undefined {
  return MODULE_CATALOG.find((m) => m.machineName === name)
}
