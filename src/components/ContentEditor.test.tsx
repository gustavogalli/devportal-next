import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContentEditor } from './ContentEditor'
import { postJson, putJson } from '@/lib/portalMutation'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: vi.fn() }) }))
vi.mock('@/lib/portalMutation', () => ({ postJson: vi.fn(), putJson: vi.fn() }))

const pushMock = vi.fn()
const mockPost = vi.mocked(postJson)
const mockPut = vi.mocked(putJson)

describe('ContentEditor', () => {
  beforeEach(() => {
    pushMock.mockReset()
    mockPost.mockReset()
    mockPut.mockReset()
    mockPost.mockResolvedValue({ ok: true, status: 201, data: {} })
    mockPut.mockResolvedValue({ ok: true, status: 200, data: {} })
  })

  it('cria: POSTa em /admin/content com type/title/status e redireciona', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    await user.type(screen.getByLabelText(/título/i), 'Novo post')
    await user.click(screen.getByRole('button', { name: /criar/i }))
    await waitFor(() => expect(mockPost).toHaveBeenCalled())
    const [path, payload] = mockPost.mock.calls[0]!
    expect(path).toBe('/api/portal/admin/content')
    expect(payload).toMatchObject({ type: 'post', title: 'Novo post', status: 'draft' })
    expect(pushMock).toHaveBeenCalledWith('/admin/content')
  })

  it('cria com estado "Publicado" → status published', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    await user.type(screen.getByLabelText(/título/i), 'Pub')
    await user.selectOptions(screen.getByLabelText(/estado/i), 'published')
    await user.click(screen.getByRole('button', { name: /criar/i }))
    await waitFor(() => expect(mockPost).toHaveBeenCalled())
    expect(mockPost.mock.calls[0]![1]).toMatchObject({ status: 'published' })
  })

  it('cria com estado "Em revisão" → status review', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    await user.type(screen.getByLabelText(/título/i), 'Rev')
    await user.selectOptions(screen.getByLabelText(/estado/i), 'review')
    await user.click(screen.getByRole('button', { name: /criar/i }))
    await waitFor(() => expect(mockPost).toHaveBeenCalled())
    expect(mockPost.mock.calls[0]![1]).toMatchObject({ status: 'review' })
  })

  it('agendar: revela o campo de data; envia status scheduled + scheduledFor', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    await user.type(screen.getByLabelText(/título/i), 'Agendado')
    // Sem opção scheduled selecionada, o campo de data não aparece.
    expect(screen.queryByLabelText(/data e hora/i)).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText(/estado/i), 'scheduled')
    const dateField = screen.getByLabelText(/data e hora/i)
    expect(dateField).toBeInTheDocument()
    // Botão fica desabilitado enquanto a data não é informada.
    expect(screen.getByRole('button', { name: /criar/i })).toBeDisabled()
    await user.type(dateField, '2999-12-31T10:00')
    await user.click(screen.getByRole('button', { name: /criar/i }))
    await waitFor(() => expect(mockPost).toHaveBeenCalled())
    expect(mockPost.mock.calls[0]![1]).toMatchObject({
      status: 'scheduled',
      scheduledFor: '2999-12-31T10:00',
    })
  })

  it('não envia slug vazio (deixa o store derivar do título)', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    await user.type(screen.getByLabelText(/título/i), 'Sem slug')
    await user.click(screen.getByRole('button', { name: /criar/i }))
    await waitFor(() => expect(mockPost).toHaveBeenCalled())
    expect(mockPost.mock.calls[0]![1]).not.toHaveProperty('slug')
  })

  it('update: PUTa em /admin/content/[id] e não manda type', async () => {
    const user = userEvent.setup()
    render(
      <ContentEditor
        mode="update"
        targetId="c-1"
        initial={{ type: 'doc', title: 'Antigo', bodyMarkdown: 'x', status: 'draft' }}
      />,
    )
    const title = screen.getByLabelText(/título/i)
    await user.clear(title)
    await user.type(title, 'Editado')
    await user.click(screen.getByRole('button', { name: /salvar/i }))
    await waitFor(() => expect(mockPut).toHaveBeenCalled())
    const [path, payload] = mockPut.mock.calls[0]!
    expect(path).toBe('/api/portal/admin/content/c-1')
    expect(payload).toMatchObject({ title: 'Editado' })
    expect(payload).not.toHaveProperty('type')
  })

  it('mostra a pré-visualização do Markdown', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    await user.type(screen.getByLabelText(/conteúdo/i), 'texto **forte**')
    expect(screen.getByText('forte').tagName).toBe('STRONG')
  })

  it('toolbar: clicar em Negrito envolve a seleção com **', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    const textarea = screen.getByLabelText(/conteúdo/i) as HTMLTextAreaElement
    await user.type(textarea, 'abc')
    textarea.setSelectionRange(0, 3)
    await user.click(screen.getByRole('button', { name: /negrito/i }))
    expect(textarea.value).toBe('**abc**')
  })

  it('toolbar: clicar em Cabeçalho prefixa a linha com "## "', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    const textarea = screen.getByLabelText(/conteúdo/i) as HTMLTextAreaElement
    await user.type(textarea, 'Bem-vindo')
    await user.click(screen.getByRole('button', { name: /cabeçalho de seção/i }))
    expect(textarea.value).toBe('## Bem-vindo')
  })

  it('atalho Ctrl+B aplica negrito à seleção', async () => {
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    const textarea = screen.getByLabelText(/conteúdo/i) as HTMLTextAreaElement
    await user.click(textarea)
    await user.type(textarea, 'xy')
    textarea.setSelectionRange(0, 2)
    await user.keyboard('{Control>}b{/Control}')
    expect(textarea.value).toBe('**xy**')
  })

  it('erro do backend (422) é exibido', async () => {
    mockPost.mockResolvedValue({ ok: false, status: 422, data: { message: 'Título obrigatório.' } })
    const user = userEvent.setup()
    render(<ContentEditor mode="create" />)
    await user.type(screen.getByLabelText(/título/i), 'X')
    await user.click(screen.getByRole('button', { name: /criar/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Título obrigatório.')
  })
})
