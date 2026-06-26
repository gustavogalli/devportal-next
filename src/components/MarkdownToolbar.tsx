'use client'

import type { MarkdownAction } from '@/lib/markdown/editorActions'

// Barra de formatação do editor Markdown. Apenas dispara ações (lógica pura em
// editorActions); não conhece o textarea. Acessível (role=toolbar + aria-label
// por botão). onMouseDown previne o roubo de foco/seleção do textarea no clique.

type ToolbarButton = { action: MarkdownAction; label: string; title: string }

const BUTTONS: ToolbarButton[] = [
  { action: 'bold', label: 'N', title: 'Negrito (Ctrl+B)' },
  { action: 'italic', label: 'I', title: 'Itálico (Ctrl+I)' },
  { action: 'h2', label: 'H2', title: 'Cabeçalho de seção' },
  { action: 'h3', label: 'H3', title: 'Subcabeçalho' },
  { action: 'ul', label: '• Lista', title: 'Lista com marcadores' },
  { action: 'ol', label: '1. Lista', title: 'Lista numerada' },
  { action: 'quote', label: '❝ Citação', title: 'Citação' },
  { action: 'code', label: '‹ ›', title: 'Código inline' },
  { action: 'codeblock', label: '{ }', title: 'Bloco de código' },
  { action: 'link', label: 'Link', title: 'Link (Ctrl+K)' },
  { action: 'image', label: 'Imagem', title: 'Imagem' },
]

type Props = {
  onAction: (action: MarkdownAction) => void
  disabled?: boolean
}

export function MarkdownToolbar({ onAction, disabled }: Props) {
  return (
    <div className="md-toolbar" role="toolbar" aria-label="Barra de formatação">
      {BUTTONS.map((b) => (
        <button
          key={b.action}
          type="button"
          className="md-toolbar-btn"
          title={b.title}
          aria-label={b.title}
          disabled={disabled}
          // Mantém o foco/seleção no textarea quando o botão é clicado.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onAction(b.action)}
        >
          {b.label}
        </button>
      ))}
    </div>
  )
}
