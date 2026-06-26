// Renderizador Markdown → HTML para o conteúdo gerenciável do portal (blog, docs,
// FAQ, páginas). Estratégia anti-XSS: **escapa TODO o HTML da entrada primeiro** e
// só então aplica as transformações de markdown, emitindo apenas tags conhecidas e
// seguras. Links têm o href validado (http/https/mailto/relativo/âncora) — nunca
// `javascript:`/`data:`. Subconjunto suportado: headings, **bold**, _italic_,
// `code`, blocos ```code```, listas (- e 1.), > blockquote, --- hr, links e
// parágrafos. Sem dependência externa (regra "código só Node/Next.js").

const ESCAPE: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (c) => ESCAPE[c] ?? c)
}

/** Aceita apenas hrefs seguros (relativo, âncora, http(s), mailto). */
function isSafeHref(url: string): boolean {
  const u = url.trim()
  if (u.startsWith('/') || u.startsWith('#')) return true
  return /^(https?:|mailto:)/i.test(u)
}

// Sentinela (caractere nulo) para proteger spans de código inline durante as
// transformações de bold/italic/link — não ocorre em texto normal já escapado.
const SENT = String.fromCharCode(0)

/** Escapa o HTML do texto cru e então aplica as transformações inline. */
function renderInline(text: string): string {
  const codes: string[] = []
  let s = escapeHtml(text).replace(/`([^`]+)`/g, (_m, c: string) => {
    codes.push(`<code>${c}</code>`)
    return SENT + (codes.length - 1) + SENT
  })

  // Imagens ![alt](url) — antes dos links (senão o "!" fica solto). alt/url já
  // escapados; href validado (barra javascript:/data:).
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt: string, href: string) => {
    const raw = href.replace(/&amp;/g, '&')
    if (!isSafeHref(raw)) return alt
    return `<img src="${href}" alt="${alt}" loading="lazy" />`
  })

  // Links [texto](url) — texto/url já escapados; valida o href.
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, href: string) => {
    const raw = href.replace(/&amp;/g, '&')
    if (!isSafeHref(raw)) return label
    return `<a href="${href}" rel="noopener noreferrer">${label}</a>`
  })

  // Bold antes de italic (** e __ antes de * e _).
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>')
  s = s.replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
  s = s.replace(/(^|[^_])_([^_\s][^_]*?)_/g, '$1<em>$2</em>')

  // Restaura os spans de código.
  s = s.replace(new RegExp(SENT + '(\\d+)' + SENT, 'g'), (_m, i: string) => codes[Number(i)] ?? '')
  return s
}

export function renderMarkdown(src: string): string {
  if (!src) return ''
  // Parse no texto CRU (a estrutura usa `>`, `<`, etc.); o conteúdo de texto é
  // escapado na emissão (renderInline / bloco de código) — nunca antes do parse.
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let para: string[] = []
  let list: { type: 'ul' | 'ol'; items: string[] } | null = null

  const flushPara = (): void => {
    if (para.length) {
      out.push(`<p>${renderInline(para.join(' '))}</p>`)
      para = []
    }
  }
  const flushList = (): void => {
    if (list) {
      const inner = list.items.map((it) => `<li>${renderInline(it)}</li>`).join('')
      out.push(`<${list.type}>${inner}</${list.type}>`)
      list = null
    }
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''

    // Bloco de código cercado por ```
    if (/^```/.test(line.trim())) {
      flushPara()
      flushList()
      const buf: string[] = []
      i++
      while (i < lines.length && !/^```/.test((lines[i] ?? '').trim())) {
        buf.push(lines[i] ?? '')
        i++
      }
      i++ // pula a cerca de fechamento
      out.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`)
      continue
    }

    if (line.trim() === '') {
      flushPara()
      flushList()
      i++
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      flushPara()
      flushList()
      const lvl = heading[1]!.length
      out.push(`<h${lvl}>${renderInline(heading[2]!.trim())}</h${lvl}>`)
      i++
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flushPara()
      flushList()
      out.push('<hr />')
      i++
      continue
    }

    if (/^>\s?/.test(line)) {
      flushPara()
      flushList()
      out.push(`<blockquote><p>${renderInline(line.replace(/^>\s?/, ''))}</p></blockquote>`)
      i++
      continue
    }

    const ul = /^[-*]\s+(.*)$/.exec(line)
    if (ul) {
      flushPara()
      if (!list || list.type !== 'ul') {
        flushList()
        list = { type: 'ul', items: [] }
      }
      list.items.push(ul[1]!)
      i++
      continue
    }

    const ol = /^\d+\.\s+(.*)$/.exec(line)
    if (ol) {
      flushPara()
      if (!list || list.type !== 'ol') {
        flushList()
        list = { type: 'ol', items: [] }
      }
      list.items.push(ol[1]!)
      i++
      continue
    }

    flushList()
    para.push(line.trim())
    i++
  }

  flushPara()
  flushList()
  return out.join('\n')
}
