import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MarkdownToolbar } from './MarkdownToolbar'

describe('MarkdownToolbar', () => {
  it('renderiza uma toolbar acessível com os botões de formatação', () => {
    render(<MarkdownToolbar onAction={vi.fn()} />)
    expect(screen.getByRole('toolbar', { name: /formatação/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /negrito/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /itálico/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^link/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /imagem/i })).toBeInTheDocument()
  })

  it('clicar em Negrito dispara onAction("bold")', async () => {
    const onAction = vi.fn()
    const user = userEvent.setup()
    render(<MarkdownToolbar onAction={onAction} />)
    await user.click(screen.getByRole('button', { name: /negrito/i }))
    expect(onAction).toHaveBeenCalledWith('bold')
  })

  it('clicar em Lista numerada dispara onAction("ol")', async () => {
    const onAction = vi.fn()
    const user = userEvent.setup()
    render(<MarkdownToolbar onAction={onAction} />)
    await user.click(screen.getByRole('button', { name: /lista numerada/i }))
    expect(onAction).toHaveBeenCalledWith('ol')
  })

  it('disabled desabilita todos os botões', () => {
    render(<MarkdownToolbar onAction={vi.fn()} disabled />)
    for (const btn of screen.getAllByRole('button')) {
      expect(btn).toBeDisabled()
    }
  })
})
