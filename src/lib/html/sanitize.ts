// Sanitizador de HTML para o `bodyHtml` (campo "Descrição (HTML)") do detalhe do
// catálogo — escrito por administradores via /admin/catalog. Defesa em profundidade
// contra XSS armazenado: mesmo sendo conteúdo de privilégio elevado, o HTML é
// re-emitido do zero a partir de uma ALLOWLIST estrita, nunca repassado cru.
//
// Estratégia (seguro por construção, sem dependência externa — regra "código só
// Node/Next.js", espelha src/lib/markdown/render.ts):
//  1. Remove blocos perigosos com conteúdo (script/style/iframe/svg/… + comentários).
//  2. Tokeniza char-a-char respeitando aspas de atributo (um `>` dentro de aspas
//     não encerra a tag).
//  3. Re-emite SÓ tags da allowlist; todo texto é escapado; só `href` (em <a>) é
//     mantido, e apenas se passar na allowlist POSITIVA de href (relativo/âncora/
//     http(s)/mailto) — o que já barra javascript:/data:/vbscript: e variações
//     codificadas, pois nada além do permitido é aceito.
//  4. Fail-safe: um `<` que não inicia uma tag válida vira texto escapado; tags
//     abertas não fechadas são fechadas no fim (HTML bem-formado, sem vazamento).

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

/** Allowlist POSITIVA de href: relativo, âncora, http(s), mailto — nada mais. */
function isSafeHref(url: string): boolean {
  const u = url.trim()
  if (u.startsWith('/') || u.startsWith('#')) return true
  return /^(https?:|mailto:)/i.test(u)
}

// Tags de formatação seguras. Sem div/span/img/table/form/input/etc.
const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li',
  'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'code', 'pre', 'blockquote', 'hr',
])
const VOID_TAGS = new Set(['br', 'hr'])
// Elementos cujo CONTEÚDO inteiro é descartado (não só a tag).
const RAW_ELEMENTS = [
  'script', 'style', 'iframe', 'noscript', 'template', 'textarea',
  'title', 'svg', 'math', 'xmp', 'object', 'embed',
]

/** Remove comentários e elementos perigosos junto com seu conteúdo. */
function stripDangerousBlocks(html: string): string {
  let s = html.replace(/<!--[\s\S]*?-->/g, '')
  for (const tag of RAW_ELEMENTS) {
    // par aberto…fechado (não-guloso)
    s = s.replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}\\s*>`, 'gi'), '')
    // aberto sem fechamento → descarta da abertura até o fim (conservador)
    s = s.replace(new RegExp(`<${tag}\\b[\\s\\S]*$`, 'gi'), '')
  }
  return s
}

type ParsedTag = {
  tagName: string
  isClosing: boolean
  isSelfClosing: boolean
  attrs: Record<string, string>
  end: number // índice logo após o '>' (ou fim da entrada)
  terminated: boolean // achou o '>' de fechamento (false = lixo no fim da entrada)
}

/** Parseia uma tag a partir de `<` em `start`; null se não for uma tag válida. */
function parseTag(html: string, start: number): ParsedTag | null {
  let i = start + 1
  let isClosing = false
  if (html[i] === '/') {
    isClosing = true
    i++
  }
  const nameMatch = /^[a-zA-Z][a-zA-Z0-9]*/.exec(html.slice(i))
  if (!nameMatch) return null // `<` solto (ex.: "< 2") → texto literal
  const tagName = nameMatch[0].toLowerCase()
  i += nameMatch[0].length

  const attrs: Record<string, string> = {}
  let isSelfClosing = false
  let terminated = false
  while (i < html.length) {
    const c = html[i]!
    if (c === '>') {
      i++
      terminated = true
      break
    }
    if (c === '/' && html[i + 1] === '>') {
      isSelfClosing = true
      i += 2
      terminated = true
      break
    }
    if (/\s/.test(c)) {
      i++
      continue
    }
    const am = /^[^\s=/>]+/.exec(html.slice(i))
    if (!am) {
      i++
      continue
    }
    const attrName = am[0].toLowerCase()
    i += am[0].length
    while (i < html.length && /\s/.test(html[i]!)) i++
    let value = ''
    if (html[i] === '=') {
      i++
      while (i < html.length && /\s/.test(html[i]!)) i++
      const q = html[i]
      if (q === '"' || q === "'") {
        i++
        const endQ = html.indexOf(q, i)
        if (endQ === -1) {
          value = html.slice(i)
          i = html.length
        } else {
          value = html.slice(i, endQ)
          i = endQ + 1
        }
      } else {
        const vm = /^[^\s>]*/.exec(html.slice(i))
        value = vm ? vm[0] : ''
        i += value.length
      }
    }
    if (!(attrName in attrs)) attrs[attrName] = value
  }
  return { tagName, isClosing, isSelfClosing, attrs, end: i, terminated }
}

export function sanitizeHtml(input: string): string {
  if (!input) return ''
  const html = stripDangerousBlocks(input)
  const out: string[] = []
  const stack: string[] = []
  let text = ''
  let i = 0
  const n = html.length

  const flushText = (): void => {
    if (text) {
      out.push(escapeHtml(text))
      text = ''
    }
  }

  while (i < n) {
    if (html[i] !== '<') {
      text += html[i]
      i++
      continue
    }

    const parsed = parseTag(html, i)
    if (!parsed) {
      text += '<' // não é tag → caractere literal, escapado no flush
      i++
      continue
    }

    flushText()
    const { tagName, isClosing, isSelfClosing, attrs, end, terminated } = parsed
    i = end

    // Tag sem `>` de fechamento (lixo no fim da entrada): descarta o resto.
    if (!terminated) break

    if (!ALLOWED_TAGS.has(tagName)) continue // descarta a tag, mantém o texto

    if (isClosing) {
      const idx = stack.lastIndexOf(tagName)
      if (idx !== -1) {
        for (let k = stack.length - 1; k >= idx; k--) out.push(`</${stack[k]}>`)
        stack.length = idx
      }
      continue
    }

    if (VOID_TAGS.has(tagName)) {
      out.push(tagName === 'br' ? '<br />' : '<hr />')
      continue
    }

    let attrStr = ''
    if (tagName === 'a' && attrs.href !== undefined && isSafeHref(attrs.href)) {
      attrStr = ` href="${escapeHtml(attrs.href)}" rel="noopener noreferrer"`
    }
    out.push(`<${tagName}${attrStr}>`)
    if (isSelfClosing) {
      out.push(`</${tagName}>`)
    } else {
      stack.push(tagName)
    }
  }

  flushText()
  for (let k = stack.length - 1; k >= 0; k--) out.push(`</${stack[k]}>`)
  return out.join('')
}
