import 'server-only'
import { randomUUID } from 'crypto'
import { cache } from 'react'
import { and, asc, desc, eq, isNotNull, lte, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/db'
import { contentItems, contentRevisions } from '@/db/content_schema'

// Store de CONTEÚDO gerenciável do portal (blog/docs/faq/páginas) — Node-owned,
// substitui os nós editoriais do portal antigo. Padrão dos outros stores:
// interface + impl in-memory (dev/test/degradação) + impl MySQL (Drizzle) +
// ensureSchema idempotente (gated por DATABASE_URL). Body em Markdown.
//
// Bloco 1 (workflow/moderação) — estados de moderação Rascunho→Revisão→Publicado
// (+ Agendado), histórico de revisões com reverter e publicação agendada.

export const CONTENT_TYPES = ['page', 'post', 'doc', 'faq'] as const
export type ContentType = (typeof CONTENT_TYPES)[number]
// Fluxo de moderação: draft (rascunho) → review (em revisão) → published
// (publicado). `scheduled` é um published com data futura (vira público quando
// `scheduledFor` chega). Ordem aditiva: 'draft'/'published' seguem válidos.
export const CONTENT_STATUSES = ['draft', 'review', 'scheduled', 'published'] as const
export type ContentStatus = (typeof CONTENT_STATUSES)[number]

export type ContentItem = {
  id: string
  type: ContentType
  slug: string
  title: string
  summary: string
  bodyMarkdown: string
  status: ContentStatus
  authorId: string
  createdAt: string
  updatedAt: string
  publishedAt: string | null
  /** Quando status='scheduled', data/hora ISO em que vira público. Senão null. */
  scheduledFor: string | null
}

/** Snapshot completo de um estado do conteúdo (histórico de revisões). */
export type ContentRevision = {
  id: string
  contentId: string
  revision: number
  title: string
  summary: string
  bodyMarkdown: string
  slug: string
  status: ContentStatus
  scheduledFor: string | null
  editorId: string
  note: string
  createdAt: string
}

/**
 * DTO enxuto para a listagem admin — sem `bodyMarkdown`/`authorId` (o corpo
 * completo é carregado item-a-item via getContentById). Evita trafegar todo o
 * Markdown de cada item na lista. Mesma filosofia de AdminUserRow/AdminCatalogItem.
 */
export type AdminContentListItem = Pick<
  ContentItem,
  | 'id'
  | 'type'
  | 'slug'
  | 'title'
  | 'summary'
  | 'status'
  | 'createdAt'
  | 'updatedAt'
  | 'publishedAt'
  | 'scheduledFor'
>

/** DTO de revisão para a listagem (sem o corpo Markdown completo). */
export type ContentRevisionSummary = Omit<ContentRevision, 'bodyMarkdown'>

export function toContentRevisionSummary(rev: ContentRevision): ContentRevisionSummary {
  const { bodyMarkdown: _body, ...rest } = rev
  void _body
  return rest
}

export function toAdminContentListItem(item: ContentItem): AdminContentListItem {
  return {
    id: item.id,
    type: item.type,
    slug: item.slug,
    title: item.title,
    summary: item.summary,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    publishedAt: item.publishedAt,
    scheduledFor: item.scheduledFor,
  }
}

export const contentCreateSchema = z
  .object({
    type: z.enum(CONTENT_TYPES),
    title: z.string().trim().min(1, 'Título obrigatório.').max(255),
    slug: z.string().trim().max(191).optional(),
    summary: z.string().trim().max(512).optional(),
    bodyMarkdown: z.string().max(200_000).optional(),
    status: z.enum(CONTENT_STATUSES).optional(),
    // Aceita ISO ou datetime-local ('2026-12-31T10:00'); normalizado no store.
    scheduledFor: z.union([z.string(), z.null()]).optional(),
  })
  .strict()

export const contentUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    slug: z.string().trim().max(191).optional(),
    summary: z.string().trim().max(512).optional(),
    bodyMarkdown: z.string().max(200_000).optional(),
    status: z.enum(CONTENT_STATUSES).optional(),
    scheduledFor: z.union([z.string(), z.null()]).optional(),
  })
  .strict()

export class ContentStoreError extends Error {
  readonly statusCode: number
  readonly details?: Record<string, string>
  constructor(message: string, statusCode: number, details?: Record<string, string>) {
    super(message)
    this.name = 'ContentStoreError'
    this.statusCode = statusCode
    this.details = details
  }
}

/** Slug seguro a partir de um texto (sem acentos, kebab-case). */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 191)
}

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

/**
 * Normaliza a data de agendamento → ISO ou null. String vazia/null/ausente = null;
 * string não-parseável → 422 (data inválida).
 */
function parseScheduledFor(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const raw = String(value).trim()
  if (raw === '') return null
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) {
    throw new ContentStoreError('Data de agendamento inválida.', 422, {
      scheduledFor: 'Data inválida.',
    })
  }
  return d.toISOString()
}

/** Item visível ao público: publicado, OU agendado cuja hora já passou. */
function isVisiblePublic(item: ContentItem, nowMs: number): boolean {
  if (item.status === 'published') return true
  if (item.status === 'scheduled' && item.scheduledFor) {
    return new Date(item.scheduledFor).getTime() <= nowMs
  }
  return false
}

/** Data efetiva de publicação (para ordenação): publishedAt, senão scheduledFor. */
function effectivePublishedAt(item: ContentItem): string {
  return item.publishedAt ?? item.scheduledFor ?? item.createdAt
}

/**
 * Apresentação pública de um item: um agendado-vencido é exibido COMO publicado
 * (status='published', publishedAt=scheduledFor) sem escrever no banco. Mantém a
 * invariante "o que sai das leituras públicas tem status='published' e
 * publishedAt preenchido" — consumidores (blog/docs/faq) não precisam saber de
 * agendamento. O estado real só muda quando o cron roda publishDueScheduled.
 */
function asPublicView(item: ContentItem, nowMs: number): ContentItem {
  if (
    item.status === 'scheduled'
    && item.scheduledFor
    && new Date(item.scheduledFor).getTime() <= nowMs
  ) {
    return { ...item, status: 'published', publishedAt: item.publishedAt ?? item.scheduledFor, scheduledFor: null }
  }
  return item
}

export interface ContentStore {
  ensureSchema(): Promise<void>
  create(input: unknown, authorId: string): Promise<ContentItem>
  update(id: string, patch: unknown, editorId?: string): Promise<ContentItem>
  getById(id: string): Promise<ContentItem | null>
  getPublishedBySlug(type: ContentType, slug: string): Promise<ContentItem | null>
  listPublished(type: ContentType): Promise<ContentItem[]>
  listForAdmin(type?: ContentType): Promise<ContentItem[]>
  setStatus(id: string, status: ContentStatus): Promise<ContentItem>
  remove(id: string): Promise<void>
  // Bloco 1 — revisões + agendamento.
  listRevisions(contentId: string): Promise<ContentRevision[]>
  getRevision(revisionId: string): Promise<ContentRevision | null>
  revertToRevision(contentId: string, revisionId: string, editorId: string): Promise<ContentItem>
  /** Promove agendados vencidos a publicado (idempotente). Retorna os promovidos. */
  publishDueScheduled(): Promise<ContentItem[]>
}

const SEED_POST: ContentItem = {
  id: 'seed-bem-vindo',
  type: 'post',
  slug: 'bem-vindo',
  title: 'Bem-vindo ao Portal do Desenvolvedor DASA',
  summary: 'O portal para integrar suas aplicações às APIs da DASA.',
  bodyMarkdown:
    '# Bem-vindo\n\nEste é o **Portal do Desenvolvedor** da DASA.\n\n' +
    'Aqui você pode:\n\n- Explorar o catálogo de APIs\n- Registrar aplicações e gerar credenciais\n- Testar no sandbox\n\n' +
    'Comece pelo [catálogo de APIs](/apis).',
  status: 'published',
  authorId: 'system',
  createdAt: '2026-06-25T00:00:00.000Z',
  updatedAt: '2026-06-25T00:00:00.000Z',
  publishedAt: '2026-06-25T00:00:00.000Z',
  scheduledFor: null,
}

export class InMemoryContentStore implements ContentStore {
  private items: Map<string, ContentItem>
  private revisions: ContentRevision[] = []

  constructor(seed: ContentItem[] = [SEED_POST]) {
    this.items = new Map(seed.map((it) => [it.id, { ...it }]))
  }

  async ensureSchema(): Promise<void> {
    // no-op (in-memory)
  }

  private uniqueSlug(type: ContentType, base: string, ignoreId?: string): string {
    const taken = new Set(
      [...this.items.values()]
        .filter((it) => it.type === type && it.id !== ignoreId)
        .map((it) => it.slug),
    )
    let slug = base || 'item'
    let n = 2
    while (taken.has(slug)) {
      slug = `${base}-${n}`
      n++
    }
    return slug
  }

  private recordRevision(item: ContentItem, editorId: string, note: string): void {
    const number =
      this.revisions.filter((r) => r.contentId === item.id).reduce((m, r) => Math.max(m, r.revision), 0) + 1
    this.revisions.push({
      id: randomUUID(),
      contentId: item.id,
      revision: number,
      title: item.title,
      summary: item.summary,
      bodyMarkdown: item.bodyMarkdown,
      slug: item.slug,
      status: item.status,
      scheduledFor: item.scheduledFor,
      editorId,
      note,
      createdAt: nowIso(),
    })
  }

  async create(input: unknown, authorId: string): Promise<ContentItem> {
    const parsed = contentCreateSchema.safeParse(input)
    if (!parsed.success) {
      throw new ContentStoreError('Conteúdo inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const base = slugify(data.slug || data.title)
    const slug = this.uniqueSlug(data.type, base)
    const ts = nowIso()
    const status = data.status ?? 'draft'
    // scheduledFor só é validado/usado quando o estado é 'scheduled'; nos demais
    // estados uma data (mesmo inválida) é simplesmente ignorada.
    const scheduledFor = status === 'scheduled' ? parseScheduledFor(data.scheduledFor) : null
    if (status === 'scheduled' && !scheduledFor) {
      throw new ContentStoreError('Agendamento exige uma data futura.', 422, {
        scheduledFor: 'Informe a data de publicação.',
      })
    }
    const item: ContentItem = {
      id: randomUUID(),
      type: data.type,
      slug,
      title: data.title,
      summary: data.summary ?? '',
      bodyMarkdown: data.bodyMarkdown ?? '',
      status,
      authorId,
      createdAt: ts,
      updatedAt: ts,
      publishedAt: status === 'published' ? ts : null,
      scheduledFor: status === 'scheduled' ? scheduledFor : null,
    }
    this.items.set(item.id, item)
    this.recordRevision(item, authorId, 'Criação')
    return { ...item }
  }

  async update(id: string, patch: unknown, editorId?: string): Promise<ContentItem> {
    const current = this.items.get(id)
    if (!current) throw new ContentStoreError('Conteúdo não encontrado.', 404)
    const parsed = contentUpdateSchema.safeParse(patch)
    if (!parsed.success) {
      throw new ContentStoreError('Conteúdo inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const next: ContentItem = { ...current }
    if (data.title !== undefined) next.title = data.title
    if (data.summary !== undefined) next.summary = data.summary
    if (data.bodyMarkdown !== undefined) next.bodyMarkdown = data.bodyMarkdown
    // Slug vazio/só-espaços no update = no-op (preserva o atual): slugify('') é ''
    // e reescreveria o slug para "item". Só recomputa quando há um slug real.
    if (data.slug !== undefined && data.slug.trim() !== '') {
      next.slug = this.uniqueSlug(current.type, slugify(data.slug), id)
    }
    if (data.status !== undefined && data.status !== current.status) {
      next.status = data.status
      if (data.status === 'published' && !current.publishedAt) {
        next.publishedAt = nowIso()
      }
    }
    // Resolve o agendamento conforme o estado final. scheduledFor só é
    // validado/usado quando o estado final é 'scheduled'.
    if (next.status === 'scheduled') {
      const nextScheduledFor =
        data.scheduledFor !== undefined ? parseScheduledFor(data.scheduledFor) : current.scheduledFor
      if (!nextScheduledFor) {
        throw new ContentStoreError('Agendamento exige uma data futura.', 422, {
          scheduledFor: 'Informe a data de publicação.',
        })
      }
      next.scheduledFor = nextScheduledFor
    } else {
      // scheduledFor só existe quando status='scheduled'; nos demais é sempre null.
      next.scheduledFor = null
    }
    next.updatedAt = nowIso()
    this.items.set(id, next)
    this.recordRevision(next, editorId ?? current.authorId, 'Atualização')
    return { ...next }
  }

  async getById(id: string): Promise<ContentItem | null> {
    const item = this.items.get(id)
    return item ? { ...item } : null
  }

  async getPublishedBySlug(type: ContentType, slug: string): Promise<ContentItem | null> {
    const now = Date.now()
    const item = [...this.items.values()].find(
      (it) => it.type === type && it.slug === slug && isVisiblePublic(it, now),
    )
    return item ? asPublicView({ ...item }, now) : null
  }

  async listPublished(type: ContentType): Promise<ContentItem[]> {
    const now = Date.now()
    return [...this.items.values()]
      .filter((it) => it.type === type && isVisiblePublic(it, now))
      .sort((a, b) => effectivePublishedAt(b).localeCompare(effectivePublishedAt(a)))
      .map((it) => asPublicView({ ...it }, now))
  }

  async listForAdmin(type?: ContentType): Promise<ContentItem[]> {
    return [...this.items.values()]
      .filter((it) => (type ? it.type === type : true))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((it) => ({ ...it }))
  }

  async setStatus(id: string, status: ContentStatus): Promise<ContentItem> {
    return this.update(id, { status })
  }

  async remove(id: string): Promise<void> {
    if (!this.items.has(id)) throw new ContentStoreError('Conteúdo não encontrado.', 404)
    this.items.delete(id)
    this.revisions = this.revisions.filter((r) => r.contentId !== id)
  }

  async listRevisions(contentId: string): Promise<ContentRevision[]> {
    return this.revisions
      .filter((r) => r.contentId === contentId)
      .sort((a, b) => b.revision - a.revision)
      .map((r) => ({ ...r }))
  }

  async getRevision(revisionId: string): Promise<ContentRevision | null> {
    const r = this.revisions.find((rev) => rev.id === revisionId)
    return r ? { ...r } : null
  }

  async revertToRevision(
    contentId: string,
    revisionId: string,
    editorId: string,
  ): Promise<ContentItem> {
    const current = this.items.get(contentId)
    if (!current) throw new ContentStoreError('Conteúdo não encontrado.', 404)
    const rev = this.revisions.find((r) => r.id === revisionId && r.contentId === contentId)
    if (!rev) throw new ContentStoreError('Revisão não encontrada.', 404)
    // Reverter restaura o conteúdo (texto/slug) como RASCUNHO — o editor revisa
    // e republica. Não republica nem reagenda automaticamente.
    const next: ContentItem = {
      ...current,
      title: rev.title,
      summary: rev.summary,
      bodyMarkdown: rev.bodyMarkdown,
      slug: this.uniqueSlug(current.type, slugify(rev.slug), contentId),
      status: 'draft',
      scheduledFor: null,
      updatedAt: nowIso(),
    }
    this.items.set(contentId, next)
    this.recordRevision(next, editorId, `Revertido para a revisão #${rev.revision}`)
    return { ...next }
  }

  async publishDueScheduled(): Promise<ContentItem[]> {
    const now = Date.now()
    const promoted: ContentItem[] = []
    for (const item of this.items.values()) {
      if (item.status === 'scheduled' && item.scheduledFor && new Date(item.scheduledFor).getTime() <= now) {
        const next: ContentItem = {
          ...item,
          status: 'published',
          publishedAt: item.publishedAt ?? item.scheduledFor,
          scheduledFor: null,
          updatedAt: nowIso(),
        }
        this.items.set(item.id, next)
        this.recordRevision(next, 'system', 'Publicação agendada')
        promoted.push({ ...next })
      }
    }
    return promoted
  }
}

/** Erro de violação de UNIQUE/PK no MySQL (ER_DUP_ENTRY / 1062). */
function isDuplicateEntry(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const errno = (err as { errno?: unknown })?.errno
  const message = err instanceof Error ? err.message : String(err)
  return code === 'ER_DUP_ENTRY' || errno === 1062 || /duplicate entry/i.test(message)
}

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/content_(items|revisions)/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

function toIso(v: Date | string | null): string | null {
  if (v == null) return null
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString()
}

type ContentRow = typeof contentItems.$inferSelect

function rowToItem(row: ContentRow): ContentItem {
  return {
    id: row.id,
    type: row.type as ContentType,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    bodyMarkdown: row.bodyMarkdown,
    status: row.status as ContentStatus,
    authorId: row.authorId,
    createdAt: toIso(row.createdAt) ?? nowIso(),
    updatedAt: toIso(row.updatedAt) ?? nowIso(),
    publishedAt: toIso(row.publishedAt),
    scheduledFor: toIso(row.scheduledFor),
  }
}

type RevisionRow = typeof contentRevisions.$inferSelect

function rowToRevision(row: RevisionRow): ContentRevision {
  return {
    id: row.id,
    contentId: row.contentId,
    revision: row.revision,
    title: row.title,
    summary: row.summary,
    bodyMarkdown: row.bodyMarkdown,
    slug: row.slug,
    status: row.status as ContentStatus,
    scheduledFor: toIso(row.scheduledFor),
    editorId: row.editorId,
    note: row.note,
    createdAt: toIso(row.createdAt) ?? nowIso(),
  }
}

export class MysqlContentStore implements ContentStore {
  async ensureSchema(): Promise<void> {
    await getDb().execute(sqlCreateTable)
    await getDb().execute(sqlCreateRevisionsTable)
  }

  private async slugExists(type: ContentType, slug: string, ignoreId?: string): Promise<boolean> {
    const rows = await getDb()
      .select({ id: contentItems.id })
      .from(contentItems)
      .where(and(eq(contentItems.type, type), eq(contentItems.slug, slug)))
    return rows.some((r) => r.id !== ignoreId)
  }

  private async uniqueSlug(type: ContentType, base: string, ignoreId?: string): Promise<string> {
    let slug = base || 'item'
    let n = 2
    while (await this.slugExists(type, slug, ignoreId)) {
      slug = `${base}-${n}`
      n++
    }
    return slug
  }

  private async recordRevision(item: ContentItem, editorId: string, note: string): Promise<void> {
    // O número de revisão é MAX(revision)+1 por conteúdo. SELECT+INSERT não é
    // atômico → duas gravações concorrentes no mesmo item poderiam derivar o
    // mesmo número. A coluna tem UNIQUE(content_id, revision): a colisão vira
    // ER_DUP_ENTRY e re-tentamos com o número recomputado (até 5x).
    for (let attempt = 0; attempt < 5; attempt++) {
      const rows = await getDb()
        .select({ revision: contentRevisions.revision })
        .from(contentRevisions)
        .where(eq(contentRevisions.contentId, item.id))
      const number = rows.reduce((m, r) => Math.max(m, r.revision), 0) + 1
      try {
        await getDb().insert(contentRevisions).values({
          id: randomUUID(),
          contentId: item.id,
          revision: number,
          title: item.title,
          summary: item.summary,
          bodyMarkdown: item.bodyMarkdown,
          slug: item.slug,
          status: item.status,
          scheduledFor: item.scheduledFor ? new Date(item.scheduledFor) : null,
          editorId,
          note,
          createdAt: new Date(),
        })
        return
      } catch (err) {
        if (isDuplicateEntry(err) && attempt < 4) continue
        throw err
      }
    }
  }

  async create(input: unknown, authorId: string): Promise<ContentItem> {
    const parsed = contentCreateSchema.safeParse(input)
    if (!parsed.success) {
      throw new ContentStoreError('Conteúdo inválido.', 422, zodToDetails(parsed.error))
    }
    await this.ensureSchema()
    const data = parsed.data
    const slug = await this.uniqueSlug(data.type, slugify(data.slug || data.title))
    const now = new Date()
    const status = data.status ?? 'draft'
    // scheduledFor só é validado/usado quando o estado é 'scheduled'.
    const scheduledFor = status === 'scheduled' ? parseScheduledFor(data.scheduledFor) : null
    if (status === 'scheduled' && !scheduledFor) {
      throw new ContentStoreError('Agendamento exige uma data futura.', 422, {
        scheduledFor: 'Informe a data de publicação.',
      })
    }
    const id = randomUUID()
    await getDb().insert(contentItems).values({
      id,
      type: data.type,
      slug,
      title: data.title,
      summary: data.summary ?? '',
      bodyMarkdown: data.bodyMarkdown ?? '',
      status,
      authorId,
      createdAt: now,
      updatedAt: now,
      publishedAt: status === 'published' ? now : null,
      scheduledFor: status === 'scheduled' && scheduledFor ? new Date(scheduledFor) : null,
    })
    const created = await this.getById(id)
    if (!created) throw new ContentStoreError('Falha ao criar o conteúdo.', 500)
    await this.recordRevision(created, authorId, 'Criação')
    return created
  }

  async update(id: string, patch: unknown, editorId?: string): Promise<ContentItem> {
    const current = await this.getById(id)
    if (!current) throw new ContentStoreError('Conteúdo não encontrado.', 404)
    const parsed = contentUpdateSchema.safeParse(patch)
    if (!parsed.success) {
      throw new ContentStoreError('Conteúdo inválido.', 422, zodToDetails(parsed.error))
    }
    const data = parsed.data
    const set: Partial<ContentRow> = { updatedAt: new Date() }
    if (data.title !== undefined) set.title = data.title
    if (data.summary !== undefined) set.summary = data.summary
    if (data.bodyMarkdown !== undefined) set.bodyMarkdown = data.bodyMarkdown
    // Slug vazio/só-espaços = no-op (preserva o atual); ver nota no InMemory.
    if (data.slug !== undefined && data.slug.trim() !== '') {
      set.slug = await this.uniqueSlug(current.type, slugify(data.slug), id)
    }
    const nextStatus =
      data.status !== undefined && data.status !== current.status ? data.status : current.status
    if (data.status !== undefined && data.status !== current.status) {
      set.status = data.status
      if (data.status === 'published' && !current.publishedAt) set.publishedAt = new Date()
    }
    // scheduledFor só é validado/usado quando o estado final é 'scheduled'.
    if (nextStatus === 'scheduled') {
      const nextScheduledFor =
        data.scheduledFor !== undefined ? parseScheduledFor(data.scheduledFor) : current.scheduledFor
      if (!nextScheduledFor) {
        throw new ContentStoreError('Agendamento exige uma data futura.', 422, {
          scheduledFor: 'Informe a data de publicação.',
        })
      }
      set.scheduledFor = new Date(nextScheduledFor)
    } else {
      // scheduledFor só existe quando status='scheduled'; nos demais é sempre null.
      set.scheduledFor = null
    }
    await getDb().update(contentItems).set(set).where(eq(contentItems.id, id))
    const updated = await this.getById(id)
    if (!updated) throw new ContentStoreError('Conteúdo não encontrado.', 404)
    await this.recordRevision(updated, editorId ?? current.authorId, 'Atualização')
    return updated
  }

  async getById(id: string): Promise<ContentItem | null> {
    try {
      const rows = await getDb().select().from(contentItems).where(eq(contentItems.id, id)).limit(1)
      const row = rows[0]
      return row ? rowToItem(row) : null
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  /** Cláusula de visibilidade pública: publicado OU agendado já vencido. */
  private visibleWhere() {
    return or(
      eq(contentItems.status, 'published'),
      and(
        eq(contentItems.status, 'scheduled'),
        isNotNull(contentItems.scheduledFor),
        lte(contentItems.scheduledFor, new Date()),
      ),
    )
  }

  async getPublishedBySlug(type: ContentType, slug: string): Promise<ContentItem | null> {
    try {
      const rows = await getDb()
        .select()
        .from(contentItems)
        .where(and(eq(contentItems.type, type), eq(contentItems.slug, slug), this.visibleWhere()))
        .limit(1)
      const row = rows[0]
      return row ? asPublicView(rowToItem(row), Date.now()) : null
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  async listPublished(type: ContentType): Promise<ContentItem[]> {
    try {
      const now = Date.now()
      const rows = await getDb()
        .select()
        .from(contentItems)
        .where(and(eq(contentItems.type, type), this.visibleWhere()))
        .orderBy(sql`COALESCE(${contentItems.publishedAt}, ${contentItems.scheduledFor}) DESC`)
      return rows.map((row) => asPublicView(rowToItem(row), now))
    } catch (err) {
      if (isMissingTable(err)) return []
      throw err
    }
  }

  async listForAdmin(type?: ContentType): Promise<ContentItem[]> {
    try {
      const base = getDb().select().from(contentItems)
      const rows = type
        ? await base.where(eq(contentItems.type, type)).orderBy(desc(contentItems.updatedAt))
        : await base.orderBy(desc(contentItems.updatedAt))
      return rows.map(rowToItem)
    } catch (err) {
      if (isMissingTable(err)) return []
      throw err
    }
  }

  async setStatus(id: string, status: ContentStatus): Promise<ContentItem> {
    return this.update(id, { status })
  }

  async remove(id: string): Promise<void> {
    const current = await this.getById(id)
    if (!current) throw new ContentStoreError('Conteúdo não encontrado.', 404)
    await getDb().delete(contentItems).where(eq(contentItems.id, id))
    await getDb().delete(contentRevisions).where(eq(contentRevisions.contentId, id))
  }

  async listRevisions(contentId: string): Promise<ContentRevision[]> {
    try {
      const rows = await getDb()
        .select()
        .from(contentRevisions)
        .where(eq(contentRevisions.contentId, contentId))
        .orderBy(desc(contentRevisions.revision))
      return rows.map(rowToRevision)
    } catch (err) {
      if (isMissingTable(err)) return []
      throw err
    }
  }

  async getRevision(revisionId: string): Promise<ContentRevision | null> {
    try {
      const rows = await getDb()
        .select()
        .from(contentRevisions)
        .where(eq(contentRevisions.id, revisionId))
        .limit(1)
      const row = rows[0]
      return row ? rowToRevision(row) : null
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  async revertToRevision(
    contentId: string,
    revisionId: string,
    editorId: string,
  ): Promise<ContentItem> {
    const current = await this.getById(contentId)
    if (!current) throw new ContentStoreError('Conteúdo não encontrado.', 404)
    const rev = await this.getRevision(revisionId)
    if (!rev || rev.contentId !== contentId) {
      throw new ContentStoreError('Revisão não encontrada.', 404)
    }
    const slug = await this.uniqueSlug(current.type, slugify(rev.slug), contentId)
    await getDb()
      .update(contentItems)
      .set({
        title: rev.title,
        summary: rev.summary,
        bodyMarkdown: rev.bodyMarkdown,
        slug,
        status: 'draft',
        scheduledFor: null,
        updatedAt: new Date(),
      })
      .where(eq(contentItems.id, contentId))
    const updated = await this.getById(contentId)
    if (!updated) throw new ContentStoreError('Conteúdo não encontrado.', 404)
    await this.recordRevision(updated, editorId, `Revertido para a revisão #${rev.revision}`)
    return updated
  }

  async publishDueScheduled(): Promise<ContentItem[]> {
    try {
      const rows = await getDb()
        .select()
        .from(contentItems)
        .where(
          and(
            eq(contentItems.status, 'scheduled'),
            isNotNull(contentItems.scheduledFor),
            lte(contentItems.scheduledFor, new Date()),
          ),
        )
        .orderBy(asc(contentItems.scheduledFor))
      const promoted: ContentItem[] = []
      for (const row of rows) {
        const item = rowToItem(row)
        await getDb()
          .update(contentItems)
          .set({
            status: 'published',
            publishedAt: row.publishedAt ?? row.scheduledFor ?? new Date(),
            scheduledFor: null,
            updatedAt: new Date(),
          })
          .where(eq(contentItems.id, item.id))
        const updated = await this.getById(item.id)
        if (updated) {
          await this.recordRevision(updated, 'system', 'Publicação agendada')
          promoted.push(updated)
        }
      }
      return promoted
    } catch (err) {
      if (isMissingTable(err)) return []
      throw err
    }
  }
}

const sqlCreateTable = sql`
  CREATE TABLE IF NOT EXISTS content_items (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    type VARCHAR(16) NOT NULL,
    slug VARCHAR(191) NOT NULL,
    title VARCHAR(255) NOT NULL,
    summary VARCHAR(512) NOT NULL,
    body_markdown TEXT NOT NULL,
    status VARCHAR(16) NOT NULL,
    author_id VARCHAR(128) NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    published_at DATETIME NULL,
    scheduled_for DATETIME NULL,
    INDEX idx_content_type_status (type, status),
    INDEX idx_content_type_slug (type, slug)
  )
`

const sqlCreateRevisionsTable = sql`
  CREATE TABLE IF NOT EXISTS content_revisions (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    content_id VARCHAR(64) NOT NULL,
    revision INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    summary VARCHAR(512) NOT NULL,
    body_markdown TEXT NOT NULL,
    slug VARCHAR(191) NOT NULL,
    status VARCHAR(16) NOT NULL,
    scheduled_for DATETIME NULL,
    editor_id VARCHAR(128) NOT NULL,
    note VARCHAR(512) NOT NULL,
    created_at DATETIME NOT NULL,
    UNIQUE KEY uq_revision_content (content_id, revision)
  )
`

let memoryStore: InMemoryContentStore | undefined
let testStore: ContentStore | null = null

function getActiveStore(): ContentStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlContentStore()
  memoryStore ??= new InMemoryContentStore()
  return memoryStore
}

export function __setContentStoreForTests(store: ContentStore | null): void {
  testStore = store
  memoryStore = undefined
}

// --- API pública (usada por páginas e rotas) ---

// Leituras públicas envoltas em React.cache: páginas que chamam o mesmo lookup
// em `generateMetadata` e na função de página (ex.: /blog/[slug], /docs/[slug])
// deduplicam para um único acesso ao store por render. Fora de um render RSC
// (rotas, testes) o React.cache é passthrough — sem memoização entre requests.
export const listPublishedContent = cache(
  (type: ContentType): Promise<ContentItem[]> => getActiveStore().listPublished(type),
)
export const getPublishedContent = cache(
  (type: ContentType, slug: string): Promise<ContentItem | null> =>
    getActiveStore().getPublishedBySlug(type, slug),
)
export function listContentForAdmin(type?: ContentType): Promise<ContentItem[]> {
  return getActiveStore().listForAdmin(type)
}
export function getContentById(id: string): Promise<ContentItem | null> {
  return getActiveStore().getById(id)
}
export function createContent(input: unknown, authorId: string): Promise<ContentItem> {
  return getActiveStore().create(input, authorId)
}
export function updateContent(id: string, patch: unknown, editorId?: string): Promise<ContentItem> {
  return getActiveStore().update(id, patch, editorId)
}
export function setContentStatus(id: string, status: ContentStatus): Promise<ContentItem> {
  return getActiveStore().setStatus(id, status)
}
export function deleteContent(id: string): Promise<void> {
  return getActiveStore().remove(id)
}
export function listContentRevisions(contentId: string): Promise<ContentRevision[]> {
  return getActiveStore().listRevisions(contentId)
}
export function getContentRevision(revisionId: string): Promise<ContentRevision | null> {
  return getActiveStore().getRevision(revisionId)
}
export function revertContentToRevision(
  contentId: string,
  revisionId: string,
  editorId: string,
): Promise<ContentItem> {
  return getActiveStore().revertToRevision(contentId, revisionId, editorId)
}
export function publishDueScheduledContent(): Promise<ContentItem[]> {
  return getActiveStore().publishDueScheduled()
}
