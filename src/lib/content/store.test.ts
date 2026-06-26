// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import {
  ContentStoreError,
  InMemoryContentStore,
  slugify,
} from './store'

describe('slugify', () => {
  it('remove acentos e gera kebab-case', () => {
    expect(slugify('Guia de Integração Rápida')).toBe('guia-de-integracao-rapida')
  })
  it('descarta símbolos e hifens das pontas', () => {
    expect(slugify('  --Olá, Mundo!!  ')).toBe('ola-mundo')
  })
})

describe('InMemoryContentStore', () => {
  let store: InMemoryContentStore

  beforeEach(() => {
    store = new InMemoryContentStore([]) // sem seed
  })

  it('cria rascunho: status draft, publishedAt null, slug derivado do título', async () => {
    const item = await store.create({ type: 'post', title: 'Meu Primeiro Post' }, 'u1')
    expect(item.status).toBe('draft')
    expect(item.publishedAt).toBeNull()
    expect(item.slug).toBe('meu-primeiro-post')
    expect(item.authorId).toBe('u1')
  })

  it('cria publicado: publishedAt preenchido', async () => {
    const item = await store.create(
      { type: 'post', title: 'No ar', status: 'published' },
      'u1',
    )
    expect(item.status).toBe('published')
    expect(item.publishedAt).not.toBeNull()
  })

  it('slug único por tipo (colisão recebe sufixo)', async () => {
    const a = await store.create({ type: 'post', title: 'Repetido' }, 'u1')
    const b = await store.create({ type: 'post', title: 'Repetido' }, 'u1')
    expect(a.slug).toBe('repetido')
    expect(b.slug).toBe('repetido-2')
  })

  it('título vazio → 422', async () => {
    await expect(store.create({ type: 'post', title: '' }, 'u1')).rejects.toMatchObject({
      statusCode: 422,
    })
  })

  it('getPublishedBySlug ignora rascunhos', async () => {
    await store.create({ type: 'doc', title: 'Rascunho', slug: 'x' }, 'u1')
    expect(await store.getPublishedBySlug('doc', 'x')).toBeNull()
    const pub = await store.create(
      { type: 'doc', title: 'Publicado', slug: 'y', status: 'published' },
      'u1',
    )
    expect((await store.getPublishedBySlug('doc', 'y'))?.id).toBe(pub.id)
  })

  it('listPublished só publicados, ordenados por publishedAt desc', async () => {
    await store.create({ type: 'post', title: 'A', status: 'published' }, 'u1')
    await store.create({ type: 'post', title: 'B (rascunho)' }, 'u1')
    const list = await store.listPublished('post')
    expect(list).toHaveLength(1)
    expect(list[0]!.title).toBe('A')
  })

  it('update altera campos e publicar preenche publishedAt', async () => {
    const draft = await store.create({ type: 'page', title: 'Sobre' }, 'u1')
    expect(draft.publishedAt).toBeNull()
    const pub = await store.update(draft.id, { status: 'published', summary: 'resumo' })
    expect(pub.status).toBe('published')
    expect(pub.publishedAt).not.toBeNull()
    expect(pub.summary).toBe('resumo')
  })

  it('update com slug vazio/só-espaços preserva o slug atual (não vira "item")', async () => {
    const draft = await store.create({ type: 'doc', title: 'Guia X', slug: 'guia-x' }, 'u1')
    expect(draft.slug).toBe('guia-x')
    const a = await store.update(draft.id, { slug: '', title: 'Guia X2' })
    expect(a.slug).toBe('guia-x')
    const b = await store.update(draft.id, { slug: '   ' })
    expect(b.slug).toBe('guia-x')
  })

  it('update com slug não-vazio recomputa o slug', async () => {
    const draft = await store.create({ type: 'doc', title: 'Guia' }, 'u1')
    const updated = await store.update(draft.id, { slug: 'Novo Slug!' })
    expect(updated.slug).toBe('novo-slug')
  })

  it('update em id inexistente → 404', async () => {
    await expect(store.update('nope', { title: 'x' })).rejects.toBeInstanceOf(ContentStoreError)
    await expect(store.update('nope', { title: 'x' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('setStatus e remove', async () => {
    const item = await store.create({ type: 'faq', title: 'Q1', status: 'published' }, 'u1')
    const off = await store.setStatus(item.id, 'draft')
    expect(off.status).toBe('draft')
    await store.remove(item.id)
    expect(await store.getById(item.id)).toBeNull()
    await expect(store.remove(item.id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('listForAdmin traz rascunhos e publicados', async () => {
    await store.create({ type: 'post', title: 'A', status: 'published' }, 'u1')
    await store.create({ type: 'post', title: 'B' }, 'u1')
    const all = await store.listForAdmin('post')
    expect(all).toHaveLength(2)
  })

  it('store padrão vem com o post-semente publicado', async () => {
    const seeded = new InMemoryContentStore()
    const posts = await seeded.listPublished('post')
    expect(posts.some((p) => p.slug === 'bem-vindo')).toBe(true)
  })
})

describe('InMemoryContentStore — moderação (review)', () => {
  let store: InMemoryContentStore
  beforeEach(() => {
    store = new InMemoryContentStore([])
  })

  it('cria em revisão: status review, não aparece no público', async () => {
    const item = await store.create({ type: 'doc', title: 'Em revisão', status: 'review' }, 'u1')
    expect(item.status).toBe('review')
    expect(item.publishedAt).toBeNull()
    expect(await store.listPublished('doc')).toHaveLength(0)
  })

  it('fluxo rascunho → revisão → publicado', async () => {
    const draft = await store.create({ type: 'doc', title: 'Fluxo' }, 'u1')
    expect(draft.status).toBe('draft')
    const review = await store.update(draft.id, { status: 'review' })
    expect(review.status).toBe('review')
    const pub = await store.update(draft.id, { status: 'published' })
    expect(pub.status).toBe('published')
    expect(pub.publishedAt).not.toBeNull()
    expect(await store.listPublished('doc')).toHaveLength(1)
  })
})

describe('InMemoryContentStore — agendamento', () => {
  let store: InMemoryContentStore
  beforeEach(() => {
    store = new InMemoryContentStore([])
  })

  it('agendar exige data → 422 sem scheduledFor', async () => {
    await expect(
      store.create({ type: 'post', title: 'X', status: 'scheduled' }, 'u1'),
    ).rejects.toMatchObject({ statusCode: 422 })
  })

  it('data de agendamento inválida → 422', async () => {
    await expect(
      store.create({ type: 'post', title: 'X', status: 'scheduled', scheduledFor: 'nao-e-data' }, 'u1'),
    ).rejects.toMatchObject({ statusCode: 422 })
  })

  it('agendado no futuro não aparece no público; vencido aparece (lazy)', async () => {
    const future = await store.create(
      { type: 'post', title: 'Futuro', status: 'scheduled', scheduledFor: '2999-01-01T00:00:00Z' },
      'u1',
    )
    expect(future.status).toBe('scheduled')
    expect(future.scheduledFor).not.toBeNull()
    expect(await store.listPublished('post')).toHaveLength(0)

    await store.create(
      { type: 'post', title: 'Já venceu', status: 'scheduled', scheduledFor: '2020-01-01T00:00:00Z' },
      'u1',
    )
    const visible = await store.listPublished('post')
    expect(visible.map((p) => p.title)).toContain('Já venceu')
    expect(visible.map((p) => p.title)).not.toContain('Futuro')
  })

  it('publishDueScheduled promove vencidos e ignora futuros', async () => {
    const future = await store.create(
      { type: 'doc', title: 'F', status: 'scheduled', scheduledFor: '2999-01-01T00:00:00Z' },
      'u1',
    )
    const past = await store.create(
      { type: 'doc', title: 'P', status: 'scheduled', scheduledFor: '2020-01-01T00:00:00Z' },
      'u1',
    )
    const promoted = await store.publishDueScheduled()
    expect(promoted.map((p) => p.id)).toEqual([past.id])
    expect((await store.getById(past.id))?.status).toBe('published')
    expect((await store.getById(past.id))?.scheduledFor).toBeNull()
    expect((await store.getById(future.id))?.status).toBe('scheduled')
  })

  it('sair de scheduled para draft zera scheduledFor', async () => {
    const sch = await store.create(
      { type: 'page', title: 'S', status: 'scheduled', scheduledFor: '2999-01-01T00:00:00Z' },
      'u1',
    )
    const back = await store.update(sch.id, { status: 'draft' })
    expect(back.status).toBe('draft')
    expect(back.scheduledFor).toBeNull()
  })

  it('scheduledFor inválido é ignorado quando o estado não é scheduled (#3)', async () => {
    // draft + data inválida → não lança (campo só importa quando scheduled).
    const draft = await store.create(
      { type: 'post', title: 'D', status: 'draft', scheduledFor: 'lixo' },
      'u1',
    )
    expect(draft.status).toBe('draft')
    expect(draft.scheduledFor).toBeNull()
    // update de scheduled→draft com data inválida também não lança.
    const sch = await store.create(
      { type: 'post', title: 'S2', status: 'scheduled', scheduledFor: '2999-01-01T00:00:00Z' },
      'u1',
    )
    const back = await store.update(sch.id, { status: 'draft', scheduledFor: 'lixo' })
    expect(back.status).toBe('draft')
    expect(back.scheduledFor).toBeNull()
  })

  it('leitura pública apresenta agendado-vencido como publicado (#5)', async () => {
    await store.create(
      { type: 'doc', title: 'Venceu', slug: 'venceu', status: 'scheduled', scheduledFor: '2020-01-01T00:00:00Z' },
      'u1',
    )
    const pub = await store.getPublishedBySlug('doc', 'venceu')
    expect(pub).not.toBeNull()
    expect(pub!.status).toBe('published')
    expect(pub!.publishedAt).toBe('2020-01-01T00:00:00.000Z')
    expect(pub!.scheduledFor).toBeNull()
    // listPublished idem.
    const [item] = await store.listPublished('doc')
    expect(item!.status).toBe('published')
  })
})

describe('InMemoryContentStore — revisões', () => {
  let store: InMemoryContentStore
  beforeEach(() => {
    store = new InMemoryContentStore([])
  })

  it('cria a revisão #1 na criação e incrementa a cada update', async () => {
    const item = await store.create({ type: 'doc', title: 'V1' }, 'u1')
    let revs = await store.listRevisions(item.id)
    expect(revs).toHaveLength(1)
    expect(revs[0]!.revision).toBe(1)
    expect(revs[0]!.note).toBe('Criação')

    await store.update(item.id, { title: 'V2' }, 'u2')
    revs = await store.listRevisions(item.id)
    expect(revs).toHaveLength(2)
    // Ordenadas desc: a mais nova primeiro.
    expect(revs[0]!.revision).toBe(2)
    expect(revs[0]!.title).toBe('V2')
    expect(revs[0]!.editorId).toBe('u2')
  })

  it('getRevision por id', async () => {
    const item = await store.create({ type: 'doc', title: 'X' }, 'u1')
    const [rev] = await store.listRevisions(item.id)
    expect((await store.getRevision(rev!.id))?.title).toBe('X')
    expect(await store.getRevision('nao-existe')).toBeNull()
  })

  it('revertToRevision restaura o conteúdo como rascunho e grava nova revisão', async () => {
    const item = await store.create({ type: 'doc', title: 'Original', status: 'published' }, 'u1')
    const original = (await store.listRevisions(item.id))[0]!
    await store.update(item.id, { title: 'Editado', bodyMarkdown: 'novo corpo' }, 'u1')

    const reverted = await store.revertToRevision(item.id, original.id, 'u3')
    expect(reverted.title).toBe('Original')
    expect(reverted.status).toBe('draft') // revert não republica
    const revs = await store.listRevisions(item.id)
    expect(revs[0]!.note).toBe(`Revertido para a revisão #${original.revision}`)
    expect(revs[0]!.editorId).toBe('u3')
  })

  it('revertToRevision com revisão inexistente → 404', async () => {
    const item = await store.create({ type: 'doc', title: 'X' }, 'u1')
    await expect(store.revertToRevision(item.id, 'nope', 'u1')).rejects.toMatchObject({
      statusCode: 404,
    })
  })

  it('remove apaga as revisões do conteúdo', async () => {
    const item = await store.create({ type: 'doc', title: 'X' }, 'u1')
    await store.remove(item.id)
    expect(await store.listRevisions(item.id)).toHaveLength(0)
  })
})
