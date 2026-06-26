import type { Term } from './store'

// Bloco 2 (taxonomia) — montagem da árvore de termos. Módulo client-safe (só
// função pura + `import type`), reusado pelas telas client e pelas páginas server.

/** Termo com filhos aninhados (árvore). */
export type TermNode = Term & { children: TermNode[] }

/**
 * Monta a árvore de termos (raízes → filhos), ordenando por weight e nome.
 * À prova de ciclo: um nó cujo pai fecharia um ciclo (dados corrompidos) é tratado
 * como raiz — nenhum nó some e a recursão de ordenação nunca entra em loop.
 */
export function buildTermTree(terms: Term[]): TermNode[] {
  const byId = new Map<string, TermNode>()
  for (const t of terms) byId.set(t.id, { ...t, children: [] })

  // Anexar `node` sob `parentId` criaria ciclo? (sobe a cadeia de pais original.)
  const wouldCycle = (childId: string, parentId: string): boolean => {
    let cursor: string | undefined = parentId
    const seen = new Set<string>()
    while (cursor) {
      if (cursor === childId) return true
      if (seen.has(cursor)) return true
      seen.add(cursor)
      cursor = byId.get(cursor)?.parentId ?? undefined
    }
    return false
  }

  const roots: TermNode[] = []
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined
    if (parent && node.parentId && !wouldCycle(node.id, node.parentId)) {
      parent.children.push(node)
    } else {
      roots.push(node)
    }
  }
  const sortNodes = (nodes: TermNode[]): void => {
    nodes.sort((a, b) => a.weight - b.weight || a.name.localeCompare(b.name))
    for (const n of nodes) sortNodes(n.children)
  }
  sortNodes(roots)
  return roots
}
