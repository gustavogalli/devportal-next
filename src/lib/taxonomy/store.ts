import 'server-only'
import { randomUUID } from 'crypto'
import { cache } from 'react'
import { and, asc, eq, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/db'
import { taxonomyTerms, taxonomyVocabularies } from '@/db/taxonomy_schema'

// Bloco 2 (taxonomia) — store Node-owned de vocabulários + termos hierárquicos.
// Mesmo padrão dos demais stores: interface + InMemory (dev/test/degradação) +
// Mysql (Drizzle) + ensureSchema idempotente (gated por DATABASE_URL).
//
// Hierarquia: um termo aponta para um parent do MESMO vocabulário (NULL = raiz).
// Proibido ciclo (um termo não pode ser ancestral de si mesmo). Slug é único
// globalmente (rota pública /categories/[slug]); machineName é único entre
// vocabulários.

export type Vocabulary = {
  id: string
  machineName: string
  label: string
  description: string
  createdAt: string
  updatedAt: string
}

export type Term = {
  id: string
  vocabularyId: string
  parentId: string | null
  name: string
  slug: string
  description: string
  weight: number
  createdAt: string
  updatedAt: string
}

// Árvore de termos: montagem extraída para um módulo client-safe (tree.ts) e
// re-exportada aqui para compatibilidade.
export { buildTermTree, type TermNode } from './tree'

export class TaxonomyStoreError extends Error {
  readonly statusCode: number
  readonly details?: Record<string, string>
  constructor(message: string, statusCode: number, details?: Record<string, string>) {
    super(message)
    this.name = 'TaxonomyStoreError'
    this.statusCode = statusCode
    this.details = details
  }
}

export const vocabularyCreateSchema = z
  .object({
    label: z.string().trim().min(1, 'Nome obrigatório.').max(255),
    machineName: z.string().trim().max(128).optional(),
    description: z.string().trim().max(512).optional(),
  })
  .strict()

export const vocabularyUpdateSchema = z
  .object({
    label: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().max(512).optional(),
  })
  .strict()

export const termCreateSchema = z
  .object({
    vocabularyId: z.string().trim().min(1, 'Vocabulário obrigatório.').max(64),
    name: z.string().trim().min(1, 'Nome obrigatório.').max(255),
    slug: z.string().trim().max(191).optional(),
    parentId: z.union([z.string().trim().max(64), z.null()]).optional(),
    description: z.string().trim().max(512).optional(),
    weight: z.number().int().min(-128).max(127).optional(),
  })
  .strict()

export const termUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    slug: z.string().trim().max(191).optional(),
    parentId: z.union([z.string().trim().max(64), z.null()]).optional(),
    description: z.string().trim().max(512).optional(),
    weight: z.number().int().min(-128).max(127).optional(),
  })
  .strict()

function zodToDetails(error: z.ZodError): Record<string, string> {
  const details: Record<string, string> = {}
  for (const issue of error.issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : '_form'
    details[field] = issue.message.slice(0, 200)
  }
  return details
}

function nowIso(): string {
  return new Date().toISOString()
}

/** machineName/slug seguro a partir de um texto (sem acentos, kebab-case). */
export function machineSlug(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128)
}

export interface TaxonomyStore {
  ensureSchema(): Promise<void>
  // vocabulários
  listVocabularies(): Promise<Vocabulary[]>
  getVocabulary(id: string): Promise<Vocabulary | null>
  createVocabulary(input: unknown): Promise<Vocabulary>
  updateVocabulary(id: string, patch: unknown): Promise<Vocabulary>
  deleteVocabulary(id: string): Promise<void>
  // termos
  listTerms(vocabularyId?: string): Promise<Term[]>
  getTerm(id: string): Promise<Term | null>
  getTermBySlug(slug: string): Promise<Term | null>
  createTerm(input: unknown): Promise<Term>
  updateTerm(id: string, patch: unknown): Promise<Term>
  deleteTerm(id: string): Promise<void>
}

// ---------- InMemory ----------

export class InMemoryTaxonomyStore implements TaxonomyStore {
  private vocabularies: Map<string, Vocabulary>
  private terms: Map<string, Term>

  constructor(seedVocabs: Vocabulary[] = [], seedTerms: Term[] = []) {
    this.vocabularies = new Map(seedVocabs.map((v) => [v.id, { ...v }]))
    this.terms = new Map(seedTerms.map((t) => [t.id, { ...t }]))
  }

  async ensureSchema(): Promise<void> {
    // no-op (in-memory)
  }

  private uniqueMachineName(base: string, ignoreId?: string): string {
    const taken = new Set(
      [...this.vocabularies.values()].filter((v) => v.id !== ignoreId).map((v) => v.machineName),
    )
    let name = base || 'vocabulario'
    let n = 2
    while (taken.has(name)) {
      name = `${base}-${n}`
      n++
    }
    return name
  }

  private uniqueSlug(base: string, ignoreId?: string): string {
    const taken = new Set(
      [...this.terms.values()].filter((t) => t.id !== ignoreId).map((t) => t.slug),
    )
    let slug = base || 'termo'
    let n = 2
    while (taken.has(slug)) {
      slug = `${base}-${n}`
      n++
    }
    return slug
  }

  async listVocabularies(): Promise<Vocabulary[]> {
    return [...this.vocabularies.values()]
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((v) => ({ ...v }))
  }

  async getVocabulary(id: string): Promise<Vocabulary | null> {
    const v = this.vocabularies.get(id)
    return v ? { ...v } : null
  }

  async createVocabulary(input: unknown): Promise<Vocabulary> {
    const parsed = vocabularyCreateSchema.safeParse(input)
    if (!parsed.success) {
      throw new TaxonomyStoreError('Vocabulário inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const ts = nowIso()
    const vocab: Vocabulary = {
      id: randomUUID(),
      machineName: this.uniqueMachineName(machineSlug(data.machineName || data.label)),
      label: data.label,
      description: data.description ?? '',
      createdAt: ts,
      updatedAt: ts,
    }
    this.vocabularies.set(vocab.id, vocab)
    return { ...vocab }
  }

  async updateVocabulary(id: string, patch: unknown): Promise<Vocabulary> {
    const current = this.vocabularies.get(id)
    if (!current) throw new TaxonomyStoreError('Vocabulário não encontrado.', 404)
    const parsed = vocabularyUpdateSchema.safeParse(patch)
    if (!parsed.success) {
      throw new TaxonomyStoreError('Vocabulário inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const next: Vocabulary = { ...current }
    if (data.label !== undefined) next.label = data.label
    if (data.description !== undefined) next.description = data.description
    next.updatedAt = nowIso()
    this.vocabularies.set(id, next)
    return { ...next }
  }

  async deleteVocabulary(id: string): Promise<void> {
    if (!this.vocabularies.has(id)) throw new TaxonomyStoreError('Vocabulário não encontrado.', 404)
    this.vocabularies.delete(id)
    // Remove em cascata os termos do vocabulário.
    for (const [tid, t] of this.terms) {
      if (t.vocabularyId === id) this.terms.delete(tid)
    }
  }

  async listTerms(vocabularyId?: string): Promise<Term[]> {
    return [...this.terms.values()]
      .filter((t) => (vocabularyId ? t.vocabularyId === vocabularyId : true))
      .sort((a, b) => a.weight - b.weight || a.name.localeCompare(b.name))
      .map((t) => ({ ...t }))
  }

  async getTerm(id: string): Promise<Term | null> {
    const t = this.terms.get(id)
    return t ? { ...t } : null
  }

  async getTermBySlug(slug: string): Promise<Term | null> {
    const t = [...this.terms.values()].find((x) => x.slug === slug)
    return t ? { ...t } : null
  }

  /** Valida o parent: existe, mesmo vocabulário, sem ciclo. */
  private assertValidParent(vocabularyId: string, parentId: string, selfId?: string): void {
    if (parentId === selfId) {
      throw new TaxonomyStoreError('Um termo não pode ser pai de si mesmo.', 422, {
        parentId: 'Pai inválido.',
      })
    }
    const parent = this.terms.get(parentId)
    if (!parent) {
      throw new TaxonomyStoreError('Termo-pai não encontrado.', 422, { parentId: 'Pai inexistente.' })
    }
    if (parent.vocabularyId !== vocabularyId) {
      throw new TaxonomyStoreError('O pai deve ser do mesmo vocabulário.', 422, {
        parentId: 'Vocabulário diferente.',
      })
    }
    // Anti-ciclo: subir a cadeia de pais a partir do parent; se chegar em selfId, é ciclo.
    let cursor: string | null = parentId
    const seen = new Set<string>()
    while (cursor) {
      if (cursor === selfId) {
        throw new TaxonomyStoreError('Hierarquia cria um ciclo.', 422, { parentId: 'Ciclo detectado.' })
      }
      // Ciclo pré-existente nos dados (não deveria ocorrer pelo write-path) → rejeita.
      if (seen.has(cursor)) {
        throw new TaxonomyStoreError('Hierarquia cria um ciclo.', 422, { parentId: 'Ciclo detectado.' })
      }
      seen.add(cursor)
      cursor = this.terms.get(cursor)?.parentId ?? null
    }
  }

  async createTerm(input: unknown): Promise<Term> {
    const parsed = termCreateSchema.safeParse(input)
    if (!parsed.success) {
      throw new TaxonomyStoreError('Termo inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    if (!this.vocabularies.has(data.vocabularyId)) {
      throw new TaxonomyStoreError('Vocabulário não encontrado.', 422, {
        vocabularyId: 'Vocabulário inexistente.',
      })
    }
    const parentId = data.parentId ?? null
    if (parentId) this.assertValidParent(data.vocabularyId, parentId)
    const ts = nowIso()
    const term: Term = {
      id: randomUUID(),
      vocabularyId: data.vocabularyId,
      parentId,
      name: data.name,
      slug: this.uniqueSlug(machineSlug(data.slug || data.name)),
      description: data.description ?? '',
      weight: data.weight ?? 0,
      createdAt: ts,
      updatedAt: ts,
    }
    this.terms.set(term.id, term)
    return { ...term }
  }

  async updateTerm(id: string, patch: unknown): Promise<Term> {
    const current = this.terms.get(id)
    if (!current) throw new TaxonomyStoreError('Termo não encontrado.', 404)
    const parsed = termUpdateSchema.safeParse(patch)
    if (!parsed.success) {
      throw new TaxonomyStoreError('Termo inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const next: Term = { ...current }
    if (data.name !== undefined) next.name = data.name
    if (data.description !== undefined) next.description = data.description
    if (data.weight !== undefined) next.weight = data.weight
    if (data.slug !== undefined && data.slug.trim() !== '') {
      next.slug = this.uniqueSlug(machineSlug(data.slug), id)
    }
    if (data.parentId !== undefined) {
      const parentId = data.parentId
      if (parentId) {
        this.assertValidParent(current.vocabularyId, parentId, id)
        next.parentId = parentId
      } else {
        next.parentId = null
      }
    }
    next.updatedAt = nowIso()
    this.terms.set(id, next)
    return { ...next }
  }

  async deleteTerm(id: string): Promise<void> {
    const current = this.terms.get(id)
    if (!current) throw new TaxonomyStoreError('Termo não encontrado.', 404)
    this.terms.delete(id)
    // Reatribui os filhos ao pai do termo removido (não cria órfãos).
    for (const [tid, t] of this.terms) {
      if (t.parentId === id) this.terms.set(tid, { ...t, parentId: current.parentId, updatedAt: nowIso() })
    }
  }
}

// ---------- Mysql ----------

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/taxonomy_(vocabularies|terms)/i.test(message)
      && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

/** Violação de UNIQUE/PK no MySQL (ER_DUP_ENTRY / 1062). */
function isDuplicateEntry(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const errno = (err as { errno?: unknown })?.errno
  const message = err instanceof Error ? err.message : String(err)
  return code === 'ER_DUP_ENTRY' || errno === 1062 || /duplicate entry/i.test(message)
}

function toIso(v: Date | string | null): string {
  if (v == null) return nowIso()
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString()
}

type VocabRow = typeof taxonomyVocabularies.$inferSelect
type TermRow = typeof taxonomyTerms.$inferSelect

function rowToVocab(row: VocabRow): Vocabulary {
  return {
    id: row.id,
    machineName: row.machineName,
    label: row.label,
    description: row.description,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  }
}

function rowToTerm(row: TermRow): Term {
  return {
    id: row.id,
    vocabularyId: row.vocabularyId,
    parentId: row.parentId ?? null,
    name: row.name,
    slug: row.slug,
    description: row.description,
    weight: row.weight,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  }
}

export class MysqlTaxonomyStore implements TaxonomyStore {
  async ensureSchema(): Promise<void> {
    await getDb().execute(sqlCreateVocabularies)
    await getDb().execute(sqlCreateTerms)
  }

  private async machineNameExists(name: string, ignoreId?: string): Promise<boolean> {
    const rows = await getDb()
      .select({ id: taxonomyVocabularies.id })
      .from(taxonomyVocabularies)
      .where(eq(taxonomyVocabularies.machineName, name))
    return rows.some((r) => r.id !== ignoreId)
  }

  private async uniqueMachineName(base: string, ignoreId?: string): Promise<string> {
    let name = base || 'vocabulario'
    let n = 2
    while (await this.machineNameExists(name, ignoreId)) {
      name = `${base}-${n}`
      n++
    }
    return name
  }

  private async slugExists(slug: string, ignoreId?: string): Promise<boolean> {
    const rows = await getDb()
      .select({ id: taxonomyTerms.id })
      .from(taxonomyTerms)
      .where(eq(taxonomyTerms.slug, slug))
    return rows.some((r) => r.id !== ignoreId)
  }

  private async uniqueSlug(base: string, ignoreId?: string): Promise<string> {
    let slug = base || 'termo'
    let n = 2
    while (await this.slugExists(slug, ignoreId)) {
      slug = `${base}-${n}`
      n++
    }
    return slug
  }

  async listVocabularies(): Promise<Vocabulary[]> {
    try {
      const rows = await getDb()
        .select()
        .from(taxonomyVocabularies)
        .orderBy(asc(taxonomyVocabularies.label))
      return rows.map(rowToVocab)
    } catch (err) {
      if (isMissingTable(err)) return []
      throw err
    }
  }

  async getVocabulary(id: string): Promise<Vocabulary | null> {
    try {
      const rows = await getDb()
        .select()
        .from(taxonomyVocabularies)
        .where(eq(taxonomyVocabularies.id, id))
        .limit(1)
      return rows[0] ? rowToVocab(rows[0]) : null
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  async createVocabulary(input: unknown): Promise<Vocabulary> {
    const parsed = vocabularyCreateSchema.safeParse(input)
    if (!parsed.success) {
      throw new TaxonomyStoreError('Vocabulário inválido.', 422, zodToDetails(parsed.error))
    }
    await this.ensureSchema()
    const data = parsed.data
    const now = new Date()
    const id = randomUUID()
    const base = machineSlug(data.machineName || data.label)
    // uniqueMachineName + INSERT não é atômico (TOCTOU). UNIQUE(machine_name)
    // transforma a colisão concorrente em ER_DUP_ENTRY → recomputa e retenta.
    for (let attempt = 0; attempt < 5; attempt++) {
      const machineName = await this.uniqueMachineName(base)
      try {
        await getDb().insert(taxonomyVocabularies).values({
          id,
          machineName,
          label: data.label,
          description: data.description ?? '',
          createdAt: now,
          updatedAt: now,
        })
        break
      } catch (err) {
        if (isDuplicateEntry(err) && attempt < 4) continue
        throw err
      }
    }
    const created = await this.getVocabulary(id)
    if (!created) throw new TaxonomyStoreError('Falha ao criar vocabulário.', 500)
    return created
  }

  async updateVocabulary(id: string, patch: unknown): Promise<Vocabulary> {
    const current = await this.getVocabulary(id)
    if (!current) throw new TaxonomyStoreError('Vocabulário não encontrado.', 404)
    const parsed = vocabularyUpdateSchema.safeParse(patch)
    if (!parsed.success) {
      throw new TaxonomyStoreError('Vocabulário inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const set: Partial<VocabRow> = { updatedAt: new Date() }
    if (data.label !== undefined) set.label = data.label
    if (data.description !== undefined) set.description = data.description
    await getDb().update(taxonomyVocabularies).set(set).where(eq(taxonomyVocabularies.id, id))
    const updated = await this.getVocabulary(id)
    if (!updated) throw new TaxonomyStoreError('Vocabulário não encontrado.', 404)
    return updated
  }

  async deleteVocabulary(id: string): Promise<void> {
    const current = await this.getVocabulary(id)
    if (!current) throw new TaxonomyStoreError('Vocabulário não encontrado.', 404)
    await getDb().delete(taxonomyTerms).where(eq(taxonomyTerms.vocabularyId, id))
    await getDb().delete(taxonomyVocabularies).where(eq(taxonomyVocabularies.id, id))
  }

  async listTerms(vocabularyId?: string): Promise<Term[]> {
    try {
      const base = getDb().select().from(taxonomyTerms)
      const rows = vocabularyId
        ? await base
            .where(eq(taxonomyTerms.vocabularyId, vocabularyId))
            .orderBy(asc(taxonomyTerms.weight), asc(taxonomyTerms.name))
        : await base.orderBy(asc(taxonomyTerms.weight), asc(taxonomyTerms.name))
      return rows.map(rowToTerm)
    } catch (err) {
      if (isMissingTable(err)) return []
      throw err
    }
  }

  async getTerm(id: string): Promise<Term | null> {
    try {
      const rows = await getDb().select().from(taxonomyTerms).where(eq(taxonomyTerms.id, id)).limit(1)
      return rows[0] ? rowToTerm(rows[0]) : null
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  async getTermBySlug(slug: string): Promise<Term | null> {
    try {
      const rows = await getDb()
        .select()
        .from(taxonomyTerms)
        .where(eq(taxonomyTerms.slug, slug))
        .limit(1)
      return rows[0] ? rowToTerm(rows[0]) : null
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  /** Valida o parent: existe, mesmo vocabulário, sem ciclo (sobe a cadeia). */
  private async assertValidParent(
    vocabularyId: string,
    parentId: string,
    selfId?: string,
  ): Promise<void> {
    if (parentId === selfId) {
      throw new TaxonomyStoreError('Um termo não pode ser pai de si mesmo.', 422, {
        parentId: 'Pai inválido.',
      })
    }
    const parent = await this.getTerm(parentId)
    if (!parent) {
      throw new TaxonomyStoreError('Termo-pai não encontrado.', 422, { parentId: 'Pai inexistente.' })
    }
    if (parent.vocabularyId !== vocabularyId) {
      throw new TaxonomyStoreError('O pai deve ser do mesmo vocabulário.', 422, {
        parentId: 'Vocabulário diferente.',
      })
    }
    let cursor: string | null = parentId
    const seen = new Set<string>()
    while (cursor) {
      if (cursor === selfId) {
        throw new TaxonomyStoreError('Hierarquia cria um ciclo.', 422, { parentId: 'Ciclo detectado.' })
      }
      // Ciclo pré-existente nos dados (não deveria ocorrer pelo write-path) → rejeita.
      if (seen.has(cursor)) {
        throw new TaxonomyStoreError('Hierarquia cria um ciclo.', 422, { parentId: 'Ciclo detectado.' })
      }
      seen.add(cursor)
      cursor = (await this.getTerm(cursor))?.parentId ?? null
    }
  }

  async createTerm(input: unknown): Promise<Term> {
    const parsed = termCreateSchema.safeParse(input)
    if (!parsed.success) {
      throw new TaxonomyStoreError('Termo inválido.', 422, zodToDetails(parsed.error))
    }
    await this.ensureSchema()
    const data = parsed.data
    if (!(await this.getVocabulary(data.vocabularyId))) {
      throw new TaxonomyStoreError('Vocabulário não encontrado.', 422, {
        vocabularyId: 'Vocabulário inexistente.',
      })
    }
    const parentId = data.parentId ?? null
    if (parentId) await this.assertValidParent(data.vocabularyId, parentId)
    const now = new Date()
    const id = randomUUID()
    const base = machineSlug(data.slug || data.name)
    // UNIQUE(slug) → colisão concorrente vira ER_DUP_ENTRY; recomputa e retenta.
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = await this.uniqueSlug(base)
      try {
        await getDb().insert(taxonomyTerms).values({
          id,
          vocabularyId: data.vocabularyId,
          parentId,
          name: data.name,
          slug,
          description: data.description ?? '',
          weight: data.weight ?? 0,
          createdAt: now,
          updatedAt: now,
        })
        break
      } catch (err) {
        if (isDuplicateEntry(err) && attempt < 4) continue
        throw err
      }
    }
    const created = await this.getTerm(id)
    if (!created) throw new TaxonomyStoreError('Falha ao criar termo.', 500)
    return created
  }

  async updateTerm(id: string, patch: unknown): Promise<Term> {
    const current = await this.getTerm(id)
    if (!current) throw new TaxonomyStoreError('Termo não encontrado.', 404)
    const parsed = termUpdateSchema.safeParse(patch)
    if (!parsed.success) {
      throw new TaxonomyStoreError('Termo inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const set: Partial<TermRow> = { updatedAt: new Date() }
    if (data.name !== undefined) set.name = data.name
    if (data.description !== undefined) set.description = data.description
    if (data.weight !== undefined) set.weight = data.weight
    if (data.slug !== undefined && data.slug.trim() !== '') {
      set.slug = await this.uniqueSlug(machineSlug(data.slug), id)
    }
    if (data.parentId !== undefined) {
      if (data.parentId) {
        await this.assertValidParent(current.vocabularyId, data.parentId, id)
        set.parentId = data.parentId
      } else {
        set.parentId = null
      }
    }
    await getDb().update(taxonomyTerms).set(set).where(eq(taxonomyTerms.id, id))
    const updated = await this.getTerm(id)
    if (!updated) throw new TaxonomyStoreError('Termo não encontrado.', 404)
    return updated
  }

  async deleteTerm(id: string): Promise<void> {
    const current = await this.getTerm(id)
    if (!current) throw new TaxonomyStoreError('Termo não encontrado.', 404)
    // Reatribui os filhos ao pai do removido (evita órfãos) e remove o termo.
    await getDb()
      .update(taxonomyTerms)
      .set({ parentId: current.parentId, updatedAt: new Date() })
      .where(and(eq(taxonomyTerms.parentId, id), ne(taxonomyTerms.id, id)))
    await getDb().delete(taxonomyTerms).where(eq(taxonomyTerms.id, id))
  }
}

const sqlCreateVocabularies = sql`
  CREATE TABLE IF NOT EXISTS taxonomy_vocabularies (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    machine_name VARCHAR(128) NOT NULL,
    label VARCHAR(255) NOT NULL,
    description VARCHAR(512) NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_vocab_machine (machine_name)
  )
`

const sqlCreateTerms = sql`
  CREATE TABLE IF NOT EXISTS taxonomy_terms (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    vocabulary_id VARCHAR(64) NOT NULL,
    parent_id VARCHAR(64) NULL,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(191) NOT NULL,
    description VARCHAR(512) NOT NULL,
    weight INT NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_term_slug (slug),
    INDEX idx_term_vocab (vocabulary_id),
    INDEX idx_term_parent (parent_id)
  )
`

let memoryStore: InMemoryTaxonomyStore | undefined
let testStore: TaxonomyStore | null = null

function getActiveStore(): TaxonomyStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlTaxonomyStore()
  memoryStore ??= new InMemoryTaxonomyStore()
  return memoryStore
}

export function __setTaxonomyStoreForTests(store: TaxonomyStore | null): void {
  testStore = store
  memoryStore = undefined
}

// --- API pública ---

export const listTaxonomyVocabularies = cache(
  (): Promise<Vocabulary[]> => getActiveStore().listVocabularies(),
)
export function getTaxonomyVocabulary(id: string): Promise<Vocabulary | null> {
  return getActiveStore().getVocabulary(id)
}
export function createTaxonomyVocabulary(input: unknown): Promise<Vocabulary> {
  return getActiveStore().createVocabulary(input)
}
export function updateTaxonomyVocabulary(id: string, patch: unknown): Promise<Vocabulary> {
  return getActiveStore().updateVocabulary(id, patch)
}
export function deleteTaxonomyVocabulary(id: string): Promise<void> {
  return getActiveStore().deleteVocabulary(id)
}
export const listTaxonomyTerms = cache(
  (vocabularyId?: string): Promise<Term[]> => getActiveStore().listTerms(vocabularyId),
)
export function getTaxonomyTerm(id: string): Promise<Term | null> {
  return getActiveStore().getTerm(id)
}
export const getTaxonomyTermBySlug = cache(
  (slug: string): Promise<Term | null> => getActiveStore().getTermBySlug(slug),
)
export function createTaxonomyTerm(input: unknown): Promise<Term> {
  return getActiveStore().createTerm(input)
}
export function updateTaxonomyTerm(id: string, patch: unknown): Promise<Term> {
  return getActiveStore().updateTerm(id, patch)
}
export function deleteTaxonomyTerm(id: string): Promise<void> {
  return getActiveStore().deleteTerm(id)
}
