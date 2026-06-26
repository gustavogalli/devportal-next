// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import {
  InMemoryTaxonomyStore,
  TaxonomyStoreError,
  buildTermTree,
  machineSlug,
  type Term,
} from './store'

describe('machineSlug', () => {
  it('kebab-case sem acentos', () => {
    expect(machineSlug('Categorias de API')).toBe('categorias-de-api')
    expect(machineSlug('  --Saúde!!  ')).toBe('saude')
  })
})

describe('buildTermTree', () => {
  it('aninha filhos e ordena por weight depois nome', () => {
    const t = (o: Partial<Term>): Term => ({
      id: 'x', vocabularyId: 'v', parentId: null, name: 'n', slug: 's',
      description: '', weight: 0, createdAt: '', updatedAt: '', ...o,
    })
    const tree = buildTermTree([
      t({ id: 'a', name: 'A', weight: 1 }),
      t({ id: 'b', name: 'B', weight: 0 }),
      t({ id: 'a1', name: 'A1', parentId: 'a' }),
    ])
    expect(tree.map((n) => n.id)).toEqual(['b', 'a']) // weight 0 antes de 1
    expect(tree.find((n) => n.id === 'a')!.children.map((c) => c.id)).toEqual(['a1'])
  })

  it('parent inexistente vira raiz (sem perder o termo)', () => {
    const t: Term = {
      id: 'orf', vocabularyId: 'v', parentId: 'ghost', name: 'Órfão', slug: 'orf',
      description: '', weight: 0, createdAt: '', updatedAt: '',
    }
    expect(buildTermTree([t]).map((n) => n.id)).toEqual(['orf'])
  })

  it('é à prova de ciclo: termos em ciclo viram raízes sem loop (#3)', () => {
    const cyc = (id: string, parentId: string): Term => ({
      id, vocabularyId: 'v', parentId, name: id, slug: id, description: '', weight: 0,
      createdAt: '', updatedAt: '',
    })
    const tree = buildTermTree([cyc('a', 'b'), cyc('b', 'a')])
    const ids = new Set<string>()
    const collect = (nodes: { id: string; children: { id: string; children: unknown[] }[] }[]): void => {
      for (const n of nodes) {
        ids.add(n.id)
        collect(n.children as never)
      }
    }
    collect(tree as never)
    expect(ids.has('a')).toBe(true)
    expect(ids.has('b')).toBe(true)
  })
})

describe('InMemoryTaxonomyStore — vocabulários', () => {
  let store: InMemoryTaxonomyStore
  beforeEach(() => {
    store = new InMemoryTaxonomyStore()
  })

  it('cria com machineName derivado e único', async () => {
    const a = await store.createVocabulary({ label: 'Categorias de API' })
    expect(a.machineName).toBe('categorias-de-api')
    const b = await store.createVocabulary({ label: 'Categorias de API' })
    expect(b.machineName).toBe('categorias-de-api-2')
  })

  it('label vazio → 422', async () => {
    await expect(store.createVocabulary({ label: '' })).rejects.toMatchObject({ statusCode: 422 })
  })

  it('update altera label; 404 inexistente', async () => {
    const v = await store.createVocabulary({ label: 'X' })
    const u = await store.updateVocabulary(v.id, { label: 'Y' })
    expect(u.label).toBe('Y')
    await expect(store.updateVocabulary('nope', { label: 'Z' })).rejects.toMatchObject({ statusCode: 404 })
  })

  it('delete remove o vocabulário e seus termos em cascata', async () => {
    const v = await store.createVocabulary({ label: 'V' })
    await store.createTerm({ vocabularyId: v.id, name: 'T1' })
    await store.deleteVocabulary(v.id)
    expect(await store.getVocabulary(v.id)).toBeNull()
    expect(await store.listTerms(v.id)).toHaveLength(0)
  })
})

describe('InMemoryTaxonomyStore — termos + hierarquia', () => {
  let store: InMemoryTaxonomyStore
  let vocabId: string
  beforeEach(async () => {
    store = new InMemoryTaxonomyStore()
    vocabId = (await store.createVocabulary({ label: 'Áreas' })).id
  })

  it('cria termo com slug único e weight default 0', async () => {
    const a = await store.createTerm({ vocabularyId: vocabId, name: 'Saúde' })
    expect(a.slug).toBe('saude')
    expect(a.weight).toBe(0)
    const b = await store.createTerm({ vocabularyId: vocabId, name: 'Saúde' })
    expect(b.slug).toBe('saude-2')
  })

  it('vocabulário inexistente → 422', async () => {
    await expect(store.createTerm({ vocabularyId: 'ghost', name: 'X' })).rejects.toMatchObject({
      statusCode: 422,
    })
  })

  it('cria subtermo com parent válido', async () => {
    const pai = await store.createTerm({ vocabularyId: vocabId, name: 'Exames' })
    const filho = await store.createTerm({ vocabularyId: vocabId, name: 'Imagem', parentId: pai.id })
    expect(filho.parentId).toBe(pai.id)
  })

  it('parent de outro vocabulário → 422', async () => {
    const outro = await store.createVocabulary({ label: 'Outro' })
    const paiOutro = await store.createTerm({ vocabularyId: outro.id, name: 'P' })
    await expect(
      store.createTerm({ vocabularyId: vocabId, name: 'F', parentId: paiOutro.id }),
    ).rejects.toMatchObject({ statusCode: 422 })
  })

  it('update não pode criar ciclo (pai = descendente)', async () => {
    const a = await store.createTerm({ vocabularyId: vocabId, name: 'A' })
    const b = await store.createTerm({ vocabularyId: vocabId, name: 'B', parentId: a.id })
    // tentar tornar A filho de B (B é descendente de A) → ciclo
    await expect(store.updateTerm(a.id, { parentId: b.id })).rejects.toMatchObject({
      statusCode: 422,
    })
  })

  it('um termo não pode ser pai de si mesmo', async () => {
    const a = await store.createTerm({ vocabularyId: vocabId, name: 'A' })
    await expect(store.updateTerm(a.id, { parentId: a.id })).rejects.toMatchObject({ statusCode: 422 })
  })

  it('deleteTerm reatribui filhos ao pai do removido', async () => {
    const avo = await store.createTerm({ vocabularyId: vocabId, name: 'Avo' })
    const pai = await store.createTerm({ vocabularyId: vocabId, name: 'Pai', parentId: avo.id })
    const filho = await store.createTerm({ vocabularyId: vocabId, name: 'Filho', parentId: pai.id })
    await store.deleteTerm(pai.id)
    expect((await store.getTerm(filho.id))!.parentId).toBe(avo.id)
  })

  it('getTermBySlug', async () => {
    const t = await store.createTerm({ vocabularyId: vocabId, name: 'Cardiologia' })
    expect((await store.getTermBySlug('cardiologia'))!.id).toBe(t.id)
    expect(await store.getTermBySlug('nao-existe')).toBeNull()
  })

  it('limpar parent (null) torna o termo raiz', async () => {
    const pai = await store.createTerm({ vocabularyId: vocabId, name: 'P' })
    const filho = await store.createTerm({ vocabularyId: vocabId, name: 'F', parentId: pai.id })
    const updated = await store.updateTerm(filho.id, { parentId: null })
    expect(updated.parentId).toBeNull()
  })

  it('TaxonomyStoreError tem statusCode', async () => {
    await expect(store.getTerm('x')).resolves.toBeNull()
    const err = new TaxonomyStoreError('x', 404)
    expect(err.statusCode).toBe(404)
  })

  it('detecta ciclo pré-existente nos dados ao validar pai (#1)', async () => {
    // Semeia dados corrompidos (a↔b em ciclo) e tenta pendurar um filho em "a".
    const v = { id: 'v', machineName: 'v', label: 'V', description: '', createdAt: '', updatedAt: '' }
    const a: Term = { id: 'a', vocabularyId: 'v', parentId: 'b', name: 'A', slug: 'a', description: '', weight: 0, createdAt: '', updatedAt: '' }
    const b: Term = { id: 'b', vocabularyId: 'v', parentId: 'a', name: 'B', slug: 'b', description: '', weight: 0, createdAt: '', updatedAt: '' }
    const s = new InMemoryTaxonomyStore([v], [a, b])
    await expect(s.createTerm({ vocabularyId: 'v', name: 'C', parentId: 'a' })).rejects.toMatchObject({
      statusCode: 422,
    })
  })
})
