import { describe, expect, it, vi } from 'vitest'
import type { ApiDocRecord } from '../apiDocsStore'
import type { QualityGate } from '../spec/types'
import { enforcePublishedQualityGates } from './enforce'

function doc(slug: string, id = slug): ApiDocRecord {
  return {
    id,
    storageId: id,
    legacyNid: null,
    slug,
    title: `API ${slug}`,
    summary: '',
    body: '',
    apiProducts: [],
    categories: [],
    imageUrl: null,
    openapiSpec: '{}',
    isPublished: true,
    hasSpec: true,
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'system',
    source: 'memory',
    quality: { status: 'pass', errors: [], warnings: [], pathCount: 0, serverUrls: [] },
  }
}

function gate(failedRequired: number): QualityGate {
  return {
    status: failedRequired === 0 ? 'pass' : 'fail',
    score: failedRequired === 0 ? 100 : 50,
    passed: failedRequired === 0 ? 6 : 4,
    total: 6,
    failedRequired,
    requiredTotal: 6,
    checks: [
      { id: 'servers', label: 'Servers', status: failedRequired > 0 ? 'fail' : 'pass', required: true, message: 'Sem servers.' },
    ],
  }
}

describe('enforcePublishedQualityGates', () => {
  it('despublica APIs que reprovam o gate e registra o bloqueio', async () => {
    const unpublish = vi.fn(async () => {})
    const recordBlock = vi.fn(async () => {})
    const result = await enforcePublishedQualityGates('cron', {
      loadPublished: async () => [doc('boa'), doc('ruim')],
      evaluateGate: (d) => (d.slug === 'ruim' ? gate(2) : gate(0)),
      unpublish,
      recordBlock,
    })
    expect(result.unpublished).toEqual(['ruim'])
    expect(result.passed).toEqual(['boa'])
    expect(unpublish).toHaveBeenCalledTimes(1)
    expect(unpublish).toHaveBeenCalledWith('ruim', 'cron')
    expect(recordBlock).toHaveBeenCalledTimes(1)
    expect(recordBlock).toHaveBeenCalledWith(
      expect.objectContaining({ subjectId: 'ruim', failedRequired: 2, source: 'cron' }),
    )
  })

  it('não muta nada quando todas as APIs passam', async () => {
    const unpublish = vi.fn(async () => {})
    const recordBlock = vi.fn(async () => {})
    const result = await enforcePublishedQualityGates('admin', {
      loadPublished: async () => [doc('a'), doc('b')],
      evaluateGate: () => gate(0),
      unpublish,
      recordBlock,
    })
    expect(result.unpublished).toEqual([])
    expect(result.passed).toEqual(['a', 'b'])
    expect(unpublish).not.toHaveBeenCalled()
    expect(recordBlock).not.toHaveBeenCalled()
  })

  it('inclui o detalhe dos checks obrigatórios reprovados', async () => {
    const recordBlock = vi.fn(async () => {})
    await enforcePublishedQualityGates('cron', {
      loadPublished: async () => [doc('ruim')],
      evaluateGate: () => gate(1),
      unpublish: async () => {},
      recordBlock,
    })
    expect(recordBlock).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 'Sem servers.' }),
    )
  })
})
