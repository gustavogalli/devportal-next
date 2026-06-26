// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './render'

describe('renderMarkdown', () => {
  it('vazio → string vazia', () => {
    expect(renderMarkdown('')).toBe('')
  })

  it('parágrafo simples', () => {
    expect(renderMarkdown('hello world')).toBe('<p>hello world</p>')
  })

  it('headings de nível 1 a 6', () => {
    expect(renderMarkdown('# Título')).toBe('<h1>Título</h1>')
    expect(renderMarkdown('### Sub')).toBe('<h3>Sub</h3>')
  })

  it('bold e italic', () => {
    expect(renderMarkdown('um **forte** e _ênfase_')).toBe(
      '<p>um <strong>forte</strong> e <em>ênfase</em></p>',
    )
  })

  it('código inline', () => {
    expect(renderMarkdown('use `npm run build` agora')).toBe(
      '<p>use <code>npm run build</code> agora</p>',
    )
  })

  it('código inline PROTEGE formatação interna (** não vira bold)', () => {
    expect(renderMarkdown('`**não é bold**`')).toBe('<p><code>**não é bold**</code></p>')
  })

  it('bloco de código cercado', () => {
    expect(renderMarkdown('```\nlinha1\nlinha2\n```')).toBe(
      '<pre><code>linha1\nlinha2</code></pre>',
    )
  })

  it('lista não ordenada', () => {
    expect(renderMarkdown('- a\n- b')).toBe('<ul><li>a</li><li>b</li></ul>')
  })

  it('lista ordenada', () => {
    expect(renderMarkdown('1. a\n2. b')).toBe('<ol><li>a</li><li>b</li></ol>')
  })

  it('blockquote', () => {
    expect(renderMarkdown('> citação')).toBe('<blockquote><p>citação</p></blockquote>')
  })

  it('regra horizontal', () => {
    expect(renderMarkdown('---')).toBe('<hr />')
  })

  it('link seguro vira <a> com rel=noopener', () => {
    expect(renderMarkdown('[DASA](https://dasa.com.br)')).toBe(
      '<p><a href="https://dasa.com.br" rel="noopener noreferrer">DASA</a></p>',
    )
  })

  it('link relativo e âncora são seguros', () => {
    expect(renderMarkdown('[apis](/apis)')).toContain('<a href="/apis"')
  })

  it('ANTI-XSS: link javascript: NÃO vira href (só o texto)', () => {
    const out = renderMarkdown('[clique](javascript:alert)')
    expect(out).toBe('<p>clique</p>')
    expect(out).not.toContain('href')
  })

  it('imagem ![alt](url) relativa vira <img> seguro', () => {
    expect(renderMarkdown('![logo](/img/logo.png)')).toBe(
      '<p><img src="/img/logo.png" alt="logo" loading="lazy" /></p>',
    )
  })

  it('imagem https é aceita', () => {
    expect(renderMarkdown('![capa](https://x.dasa.com.br/a.png)')).toContain(
      '<img src="https://x.dasa.com.br/a.png" alt="capa" loading="lazy" />',
    )
  })

  it('imagem com alt vazio é válida', () => {
    expect(renderMarkdown('![](/a.png)')).toContain('<img src="/a.png" alt="" loading="lazy" />')
  })

  it('ANTI-XSS: imagem com src javascript: NÃO vira <img> (só o alt)', () => {
    const out = renderMarkdown('![x](javascript:alert)')
    expect(out).toBe('<p>x</p>')
    expect(out).not.toContain('<img')
  })

  it('ANTI-XSS: imagem com src data: é barrada', () => {
    const out = renderMarkdown('![x](data:text/html,<script>)')
    expect(out).not.toContain('<img')
  })

  it('ANTI-XSS: allowlist positiva barra DATA:/vbscript: (case e protocolos exóticos)', () => {
    // isSafeHref é allowlist positiva: só /, #, http(s):, mailto: passam.
    expect(renderMarkdown('![x](DATA:image/svg+xml;base64,abc)')).not.toContain('<img')
    expect(renderMarkdown('![x](vbscript:msgbox(1))')).not.toContain('<img')
    expect(renderMarkdown('![x](JavaScript:alert(1))')).not.toContain('<img')
  })

  it('ANTI-XSS: imagem com href entity-encoded (&#106;avascript:) é barrada', () => {
    // Começa com "&" → não casa a allowlist → barrado (vira só o alt).
    const out = renderMarkdown('![x](&#106;avascript:alert(1))')
    expect(out).not.toContain('<img')
  })

  it('ANTI-XSS: HTML da entrada é escapado, nunca renderizado', () => {
    const out = renderMarkdown('<script>alert(1)</script>')
    expect(out).not.toContain('<script>')
    expect(out).toContain('&lt;script&gt;')
  })

  it('ANTI-XSS: aspas e on-handlers viram entidades', () => {
    const out = renderMarkdown('texto "com aspas" e <img src=x onerror=y>')
    expect(out).not.toContain('<img')
    expect(out).toContain('&quot;')
  })

  it('não confunde números com o sentinela de código (sem colisão)', () => {
    expect(renderMarkdown('valores 0 e 1 e 2')).toBe('<p>valores 0 e 1 e 2</p>')
  })

  it('documento com múltiplos blocos', () => {
    const md = '# Guia\n\nIntro com **negrito**.\n\n- item 1\n- item 2\n\n> nota final'
    const out = renderMarkdown(md)
    expect(out).toContain('<h1>Guia</h1>')
    expect(out).toContain('<p>Intro com <strong>negrito</strong>.</p>')
    expect(out).toContain('<ul><li>item 1</li><li>item 2</li></ul>')
    expect(out).toContain('<blockquote><p>nota final</p></blockquote>')
  })
})
