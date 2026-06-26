import { describe, expect, it } from 'vitest'
import { applyMarkdownAction, type EditorState } from './editorActions'

// Helper: marca a seleção com │ para legibilidade dos casos.
function state(value: string, start: number, end = start): EditorState {
  return { value, start, end }
}

describe('applyMarkdownAction — inline (bold/italic/code)', () => {
  it('envolve a seleção com negrito e move a seleção para o conteúdo', () => {
    const r = applyMarkdownAction('bold', state('abc', 0, 3))
    expect(r.value).toBe('**abc**')
    expect(r.value.slice(r.start, r.end)).toBe('abc')
  })

  it('itálico usa um único asterisco', () => {
    const r = applyMarkdownAction('italic', state('xy', 0, 2))
    expect(r.value).toBe('*xy*')
  })

  it('código inline usa crase', () => {
    const r = applyMarkdownAction('code', state('v', 0, 1))
    expect(r.value).toBe('`v`')
  })

  it('seleção vazia insere os marcadores com o cursor no meio', () => {
    const r = applyMarkdownAction('bold', state('', 0, 0))
    expect(r.value).toBe('****')
    expect(r.start).toBe(2)
    expect(r.end).toBe(2)
  })

  it('toggle off quando os marcadores estão imediatamente fora da seleção', () => {
    // "**abc**" com a seleção sobre "abc"
    const r = applyMarkdownAction('bold', state('**abc**', 2, 5))
    expect(r.value).toBe('abc')
    expect(r.value.slice(r.start, r.end)).toBe('abc')
  })

  it('toggle off quando a própria seleção inclui os marcadores', () => {
    const r = applyMarkdownAction('bold', state('**abc**', 0, 7))
    expect(r.value).toBe('abc')
    expect(r.value.slice(r.start, r.end)).toBe('abc')
  })

  it('preserva o texto ao redor da seleção', () => {
    const r = applyMarkdownAction('bold', state('pre sel pos', 4, 7))
    expect(r.value).toBe('pre **sel** pos')
  })
})

describe('applyMarkdownAction — prefixo de linha (headings/listas/quote)', () => {
  it('adiciona "## " no início da linha', () => {
    const r = applyMarkdownAction('h2', state('Titulo', 0, 0))
    expect(r.value).toBe('## Titulo')
  })

  it('h3 usa "### "', () => {
    const r = applyMarkdownAction('h3', state('Sub', 0, 0))
    expect(r.value).toBe('### Sub')
  })

  it('lista não-ordenada prefixa cada linha selecionada', () => {
    const r = applyMarkdownAction('ul', state('um\ndois\ntres', 0, 12))
    expect(r.value).toBe('- um\n- dois\n- tres')
  })

  it('lista ordenada usa "1. "', () => {
    const r = applyMarkdownAction('ol', state('a\nb', 0, 3))
    expect(r.value).toBe('1. a\n1. b')
  })

  it('citação prefixa com "> "', () => {
    const r = applyMarkdownAction('quote', state('cite', 0, 0))
    expect(r.value).toBe('> cite')
  })

  it('toggle off remove o prefixo quando todas as linhas já o têm', () => {
    const r = applyMarkdownAction('ul', state('- um\n- dois', 0, 11))
    expect(r.value).toBe('um\ndois')
  })

  it('aplica o prefixo só às linhas tocadas, preservando as demais', () => {
    const value = 'linha0\nalvo\nlinha2'
    const start = value.indexOf('alvo')
    const r = applyMarkdownAction('h2', state(value, start, start + 4))
    expect(r.value).toBe('linha0\n## alvo\nlinha2')
  })

  it('prefixa corretamente quando o cursor está no meio de uma linha', () => {
    const value = 'abcdef'
    const r = applyMarkdownAction('quote', state(value, 3, 3))
    expect(r.value).toBe('> abcdef')
  })
})

describe('applyMarkdownAction — link e imagem', () => {
  it('link usa a seleção como rótulo e seleciona o href placeholder', () => {
    const r = applyMarkdownAction('link', state('DASA', 0, 4))
    expect(r.value).toBe('[DASA](https://)')
    expect(r.value.slice(r.start, r.end)).toBe('https://')
  })

  it('link sem seleção usa rótulo padrão "texto"', () => {
    const r = applyMarkdownAction('link', state('', 0, 0))
    expect(r.value).toBe('[texto](https://)')
  })

  it('link aceita uma url fornecida', () => {
    const r = applyMarkdownAction('link', state('site', 0, 4), { url: 'https://dasa.com.br' })
    expect(r.value).toBe('[site](https://dasa.com.br)')
    expect(r.value.slice(r.start, r.end)).toBe('https://dasa.com.br')
  })

  it('imagem usa a sintaxe ![alt](url)', () => {
    const r = applyMarkdownAction('image', state('logo', 0, 4))
    expect(r.value).toBe('![logo](https://)')
  })
})

describe('applyMarkdownAction — bloco de código', () => {
  it('envolve a seleção numa cerca ```', () => {
    const r = applyMarkdownAction('codeblock', state('const x = 1', 0, 11))
    expect(r.value).toBe('```\nconst x = 1\n```')
    expect(r.value.slice(r.start, r.end)).toBe('const x = 1')
  })

  it('seleção vazia insere um placeholder dentro do bloco', () => {
    const r = applyMarkdownAction('codeblock', state('', 0, 0))
    expect(r.value).toBe('```\ncódigo\n```')
  })
})
