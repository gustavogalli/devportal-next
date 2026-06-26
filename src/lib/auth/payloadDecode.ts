// Decodificação tolerante do corpo das requisições de autenticação.
//
// Aceita os dois formatos de envio que o portal recebe:
//   - application/x-www-form-urlencoded (e multipart/form-data): campos de formulário;
//   - application/json: corpo JSON.
// Os campos de formulário têm precedência (espelhando o contrato): quando o
// content-type indica formulário, o corpo é lido como tal; caso contrário é
// lido como JSON cru.
//
// Em ambos os caminhos o resultado passa por `normalizePayload`: qualquer valor
// string que seja, ele próprio, um JSON (objeto ou array) é desembrulhado para a
// estrutura correspondente — recursivamente. Strings comuns NÃO são alteradas
// (nem trimadas): o trim serve apenas para detectar o JSON embutido.
//
// Tolerante por design: corpo ausente, em branco ou não interpretável vira `{}`
// — quem consome aplica a validação (ex.: Zod) e decide o erro a devolver.

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Percorre o valor recursivamente. Para cada string que, após trim, começa com
 * `{` ou `[` e parseia para objeto/array, substitui pela estrutura parseada (e
 * a normaliza também). Demais strings e valores não-string são preservados como
 * estão.
 */
export function normalizePayload(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizePayload(item))
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      out[key] = normalizePayload(item)
    }
    return out
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    const first = trimmed[0]
    if (first !== '{' && first !== '[') {
      // Não parece JSON embutido — preserva a string original (sem trim).
      return value
    }
    try {
      const decoded: unknown = JSON.parse(trimmed)
      if (Array.isArray(decoded) || isPlainObject(decoded)) {
        return normalizePayload(decoded)
      }
    } catch {
      // Começa com { ou [ mas não é JSON válido — preserva o original.
    }
    return value
  }
  // Números, booleanos, null, undefined: preservados.
  return value
}

function looksLikeForm(contentType: string): boolean {
  const ct = contentType.toLowerCase()
  return (
    ct.includes('application/x-www-form-urlencoded') ||
    ct.includes('multipart/form-data')
  )
}

/**
 * Decodifica o corpo da requisição num objeto de campos normalizado. Sempre
 * resolve para um `Record<string, unknown>` (corpo de auth é sempre um objeto);
 * arrays/escalares no topo e corpos ilegíveis viram `{}`.
 */
export async function decodePayload(
  request: Request,
): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('content-type') ?? ''

  if (looksLikeForm(contentType)) {
    const form = await request.formData().catch(() => null)
    const obj: Record<string, unknown> = {}
    if (form) {
      for (const [key, value] of form.entries()) {
        // Campos de formulário são strings; entradas de arquivo (File) ficam de
        // fora — corpos de autenticação não carregam arquivos.
        if (typeof value === 'string') obj[key] = value
      }
    }
    const normalized = normalizePayload(obj)
    return isPlainObject(normalized) ? normalized : {}
  }

  const raw = await request.text().catch(() => '')
  const trimmed = raw.trim()
  if (trimmed === '') return {}

  let decoded: unknown
  try {
    decoded = JSON.parse(trimmed)
  } catch {
    return {}
  }
  const normalized = normalizePayload(decoded)
  return isPlainObject(normalized) ? normalized : {}
}
