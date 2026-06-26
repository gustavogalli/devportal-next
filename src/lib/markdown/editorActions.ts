// Ações de formatação para o editor Markdown rico (toolbar + atalhos de teclado).
// Funções PURAS sobre o estado do textarea (value + seleção), sem React nem DOM —
// testáveis isoladamente. A sintaxe emitida casa com o subconjunto que
// `renderMarkdown` (src/lib/markdown/render.ts) entende. Sem dependência externa.

export type EditorState = { value: string; start: number; end: number }

export type MarkdownAction =
  | 'bold'
  | 'italic'
  | 'code'
  | 'h2'
  | 'h3'
  | 'ul'
  | 'ol'
  | 'quote'
  | 'codeblock'
  | 'link'
  | 'image'

export type ApplyOptions = { url?: string }

const INLINE_MARKER: Record<'bold' | 'italic' | 'code', string> = {
  bold: '**',
  italic: '*',
  code: '`',
}

const LINE_PREFIX: Record<'h2' | 'h3' | 'ul' | 'ol' | 'quote', string> = {
  h2: '## ',
  h3: '### ',
  ul: '- ',
  ol: '1. ',
  quote: '> ',
}

/** Envolve a seleção com `marker` (ou remove, se já estiver envolvida = toggle). */
function wrapInline(state: EditorState, marker: string): EditorState {
  const { value, start, end } = state
  const before = value.slice(0, start)
  const selected = value.slice(start, end)
  const after = value.slice(end)
  const ml = marker.length

  // Toggle off — marcadores imediatamente fora da seleção.
  if (before.endsWith(marker) && after.startsWith(marker)) {
    return {
      value: before.slice(0, -ml) + selected + after.slice(ml),
      start: start - ml,
      end: end - ml,
    }
  }

  // Toggle off — a própria seleção começa e termina com o marcador.
  if (selected.length >= 2 * ml && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(ml, selected.length - ml)
    return { value: before + inner + after, start, end: start + inner.length }
  }

  // Seleção vazia — insere os marcadores e põe o cursor entre eles.
  if (selected.length === 0) {
    const pos = start + ml
    return { value: before + marker + marker + after, start: pos, end: pos }
  }

  // Caso geral — envolve a seleção.
  return {
    value: before + marker + selected + marker + after,
    start: start + ml,
    end: end + ml,
  }
}

/** Adiciona (ou remove) `prefix` no início de cada linha tocada pela seleção. */
function toggleLinePrefix(state: EditorState, prefix: string): EditorState {
  const { value, start, end } = state
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  let lineEnd = value.indexOf('\n', end)
  if (lineEnd === -1) lineEnd = value.length

  const block = value.slice(lineStart, lineEnd)
  const lines = block.split('\n')
  const allPrefixed = lines.every((l) => l.startsWith(prefix))
  const newLines = allPrefixed
    ? lines.map((l) => l.slice(prefix.length))
    : lines.map((l) => prefix + l)
  const newBlock = newLines.join('\n')

  return {
    value: value.slice(0, lineStart) + newBlock + value.slice(lineEnd),
    start: lineStart,
    end: lineStart + newBlock.length,
  }
}

/** Insere `[label](url)` ou `![alt](url)`, deixando o href selecionado para edição. */
function insertLink(state: EditorState, isImage: boolean, url?: string): EditorState {
  const { value, start, end } = state
  const selected = value.slice(start, end)
  const label = selected || (isImage ? 'alt' : 'texto')
  const href = url && url.length > 0 ? url : 'https://'
  const bang = isImage ? '!' : ''
  const snippet = `${bang}[${label}](${href})`

  const hrefStart = start + bang.length + 1 + label.length + 2 // após "![label]("
  return {
    value: value.slice(0, start) + snippet + value.slice(end),
    start: hrefStart,
    end: hrefStart + href.length,
  }
}

/** Envolve a seleção num bloco de código cercado por ```. */
function insertCodeBlock(state: EditorState): EditorState {
  const { value, start, end } = state
  const selected = value.slice(start, end) || 'código'
  const snippet = '```\n' + selected + '\n```'
  const innerStart = start + 4 // após "```\n"
  return {
    value: value.slice(0, start) + snippet + value.slice(end),
    start: innerStart,
    end: innerStart + selected.length,
  }
}

/** Aplica uma ação de formatação ao estado do editor e devolve o novo estado. */
export function applyMarkdownAction(
  action: MarkdownAction,
  state: EditorState,
  opts: ApplyOptions = {},
): EditorState {
  switch (action) {
    case 'bold':
    case 'italic':
    case 'code':
      return wrapInline(state, INLINE_MARKER[action])
    case 'h2':
    case 'h3':
    case 'ul':
    case 'ol':
    case 'quote':
      return toggleLinePrefix(state, LINE_PREFIX[action])
    case 'codeblock':
      return insertCodeBlock(state)
    case 'link':
      return insertLink(state, false, opts.url)
    case 'image':
      return insertLink(state, true, opts.url)
  }
}
