import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: vi.fn() }) }))

import { CatalogEditor } from './CatalogEditor'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  pushMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('CatalogEditor (create)', () => {
  it('POSTa em /admin/catalog com os campos normalizados e navega no sucesso', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'n9' }) })
    render(<CatalogEditor mode="create" />)

    await userEvent.type(screen.getByLabelText('Título'), 'Minha API')
    await userEvent.type(screen.getByLabelText('Slug'), 'minha-api')
    await userEvent.type(screen.getByLabelText(/API Products/), 'prod-a , prod-b')
    await userEvent.click(screen.getByRole('button', { name: 'Criar API Doc' }))

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/portal/admin/catalog')
    const sent = JSON.parse(init.body)
    expect(sent).toMatchObject({
      title: 'Minha API',
      slug: 'minha-api',
      apiProducts: ['prod-a', 'prod-b'],
      openapiSpec: null,
      isPublished: false,
    })
    expect(pushMock).toHaveBeenCalledWith('/admin/catalog')
  })

  it('botão desabilitado sem título', () => {
    render(<CatalogEditor mode="create" />)
    expect(screen.getByRole('button', { name: 'Criar API Doc' })).toBeDisabled()
  })

  it('mostra a mensagem do quality gate quando o backend rejeita (422)', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ message: 'Publicação exige servers e schemas.' }) })
    render(<CatalogEditor mode="create" />)
    await userEvent.type(screen.getByLabelText('Título'), 'X')
    await userEvent.click(screen.getByRole('button', { name: 'Criar API Doc' }))
    expect(await screen.findByText('Publicação exige servers e schemas.')).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
  })
})

describe('CatalogEditor (update)', () => {
  it('pré-preenche e POSTa em /admin/catalog/[id]', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: '47' }) })
    render(
      <CatalogEditor
        mode="update"
        targetId="47"
        initial={{ title: 'Existente', slug: 'existente', apiProducts: ['p1'], isPublished: true }}
      />,
    )
    expect(screen.getByLabelText('Título')).toHaveValue('Existente')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/portal/admin/catalog/47')
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({ apiProducts: ['p1'], isPublished: true })
  })
})
