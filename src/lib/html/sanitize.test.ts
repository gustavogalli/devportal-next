import { describe, expect, it } from 'vitest'
import { sanitizeHtml } from './sanitize'

// Sanitizador de HTML para o `bodyHtml` (Descrição HTML) do detalhe do catálogo,
// escrito por administradores. Defesa em profundidade (XSS armazenado): allowlist
// estrita de tags/atributos, re-emissão escapada, href por allowlist positiva.
describe('sanitizeHtml', () => {
  describe('formatação legítima preservada', () => {
    it('mantém parágrafos e ênfase', () => {
      expect(sanitizeHtml('<p>Olá <strong>mundo</strong> e <em>tchau</em></p>')).toBe(
        '<p>Olá <strong>mundo</strong> e <em>tchau</em></p>',
      )
    })

    it('mantém listas', () => {
      expect(sanitizeHtml('<ul><li>a</li><li>b</li></ul>')).toBe('<ul><li>a</li><li>b</li></ul>')
    })

    it('mantém headings (h2-h4)', () => {
      expect(sanitizeHtml('<h2>Título</h2>')).toBe('<h2>Título</h2>')
    })

    it('preserva link http(s) e injeta rel de segurança', () => {
      const out = sanitizeHtml('<a href="https://dasa.com.br">link</a>')
      expect(out).toContain('href="https://dasa.com.br"')
      expect(out).toContain('rel="noopener noreferrer"')
      expect(out).toContain('>link</a>')
    })

    it('preserva link relativo e âncora', () => {
      expect(sanitizeHtml('<a href="/apis">x</a>')).toContain('href="/apis"')
      expect(sanitizeHtml('<a href="#secao">x</a>')).toContain('href="#secao"')
    })

    it('normaliza void elements', () => {
      expect(sanitizeHtml('linha1<br>linha2')).toBe('linha1<br />linha2')
      expect(sanitizeHtml('<hr>')).toBe('<hr />')
    })

    it('string vazia → vazio', () => {
      expect(sanitizeHtml('')).toBe('')
      expect(sanitizeHtml('   ')).toBe('   ')
    })
  })

  describe('XSS bloqueado', () => {
    it('remove <script> com seu conteúdo', () => {
      expect(sanitizeHtml('<p>ok</p><script>alert(1)</script>')).toBe('<p>ok</p>')
    })

    it('remove <script> em maiúsculas', () => {
      expect(sanitizeHtml('<SCRIPT>alert(1)</SCRIPT>')).toBe('')
    })

    it('remove <style> com seu conteúdo', () => {
      expect(sanitizeHtml('<style>body{background:url(x)}</style>texto')).toBe('texto')
    })

    it('remove <iframe>', () => {
      expect(sanitizeHtml('<iframe src="https://evil.example"></iframe>')).toBe('')
    })

    it('descarta tag não permitida mas mantém o texto', () => {
      expect(sanitizeHtml('<div>conteúdo</div>')).toBe('conteúdo')
    })

    it('remove <img> com onerror', () => {
      expect(sanitizeHtml('<img src=x onerror="alert(1)">')).toBe('')
    })

    it('remove handlers inline (on*) de tags permitidas', () => {
      const out = sanitizeHtml('<p onclick="alert(1)">texto</p>')
      expect(out).toBe('<p>texto</p>')
      expect(out).not.toContain('onclick')
    })

    it('remove style inline de tags permitidas', () => {
      expect(sanitizeHtml('<p style="position:fixed">x</p>')).toBe('<p>x</p>')
    })

    it('bloqueia href javascript: (não emite o href)', () => {
      const out = sanitizeHtml('<a href="javascript:alert(1)">x</a>')
      expect(out).not.toContain('javascript')
      expect(out).not.toContain('href')
      expect(out).toContain('x')
    })

    it('bloqueia href data:', () => {
      const out = sanitizeHtml('<a href="data:text/html,<b>">x</a>')
      expect(out).not.toContain('data:')
      expect(out).not.toContain('href')
    })

    it('bloqueia javascript: codificado por entidade', () => {
      const out = sanitizeHtml('<a href="&#106;avascript:alert(1)">x</a>')
      expect(out).not.toContain('href')
    })

    it('escapa < e > soltos em texto', () => {
      const out = sanitizeHtml('<p>1 < 2 e 3 > 2</p>')
      expect(out).toContain('&lt;')
      expect(out).toContain('&gt;')
      expect(out).not.toMatch(/<(?!\/?p\b)/) // nenhuma tag além de <p>/</p>
    })

    it('não encerra a tag prematuramente com > dentro de atributo entre aspas', () => {
      const out = sanitizeHtml('<a title="x>y" href="https://ok.example">link</a>')
      expect(out).toContain('href="https://ok.example"')
      expect(out).toContain('>link</a>')
      expect(out).not.toContain('title')
    })

    it('descarta atributos extras de <a>, mantendo só href (on* separado por aspas reais)', () => {
      const out = sanitizeHtml('<a href="https://ok.example" onmouseover="alert(1)">x</a>')
      expect(out).toBe('<a href="https://ok.example" rel="noopener noreferrer">x</a>')
      expect(out).not.toContain('onmouseover')
    })

    it('escapa aspas no valor do href (não permite quebrar o atributo)', () => {
      // `"` real no valor seria fim do atributo no parser; aqui o valor já vem
      // sem aspas internas, mas garantimos que qualquer aspa emitida é escapada.
      const out = sanitizeHtml('<a href=\'https://x.example/"onerror=y\'>x</a>')
      expect(out).not.toMatch(/href="[^"]*"[^>]*onerror/) // onerror nunca vira atributo
      expect(out).toContain('&quot;')
    })
  })

  // Prova via DOM: insere o output no jsdom (simula o que o browser faz com
  // dangerouslySetInnerHTML) e garante que NENHUM elemento perigoso ou handler
  // inline/href executável sobrevive. Mais forte que asserções de string —
  // pega mXSS e reinterpretações de tag.
  describe('prova de segurança via DOM (re-parse)', () => {
    const attacks = [
      '<scri<script>pt>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '<svg><script>alert(1)</script></svg>',
      '<svg/onload=alert(1)>',
      '<a href="javascript:alert(1)">x</a>',
      '<a href="JaVaScRiPt:alert(1)">x</a>',
      '<a href=" javascript:alert(1)">x</a>',
      '<a href="&#106;avascript:alert(1)">x</a>',
      '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>',
      '<a href="https://ok" onmouseover=alert(1)>x</a>',
      '<p/onmouseover=alert(1)>hi</p>',
      '<<a>img src=x onerror=alert(1)>',
      '<form><button formaction=javascript:alert(1)>x',
      '<style onload=alert(1)>x</style>',
      '<iframe src=javascript:alert(1)></iframe>',
      '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
    ]

    it.each(attacks)('neutraliza %j no DOM', (payload) => {
      const host = document.createElement('div')
      host.innerHTML = sanitizeHtml(payload)

      // Nenhum elemento executável/perigoso.
      expect(
        host.querySelectorAll('script, img, svg, iframe, style, object, embed, form, button'),
      ).toHaveLength(0)

      // Nenhum handler inline nem href/src executável em qualquer descendente.
      for (const el of host.querySelectorAll('*')) {
        for (const attr of el.attributes) {
          expect(attr.name.startsWith('on')).toBe(false)
          if (attr.name === 'href' || attr.name === 'src') {
            expect(attr.value).not.toMatch(/^\s*(javascript|data|vbscript):/i)
          }
        }
      }
    })
  })

  describe('robustez estrutural', () => {
    it('fecha tags abertas não terminadas', () => {
      expect(sanitizeHtml('<strong>texto')).toBe('<strong>texto</strong>')
    })

    it('rebalanceia aninhamento cruzado', () => {
      expect(sanitizeHtml('<strong><em>x</strong></em>')).toBe('<strong><em>x</em></strong>')
    })

    it('remove comentários HTML', () => {
      expect(sanitizeHtml('<p>a</p><!-- <script>alert(1)</script> --><p>b</p>')).toBe(
        '<p>a</p><p>b</p>',
      )
    })

    it('descarta tag não terminada no fim da entrada', () => {
      expect(sanitizeHtml('texto <a href="https://x.example"')).toBe('texto ')
    })
  })
})
