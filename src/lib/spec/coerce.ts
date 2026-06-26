/**
 * Coerção defensiva para documentos OpenAPI/Swagger.
 *
 * Uma spec carregada de YAML/JSON é dado não confiável: campos podem vir
 * ausentes, com o tipo errado ou nulos. Estes helpers normalizam o acesso a
 * valores escalares, listas e mapas sem lançar — o extrator sempre recebe um
 * tipo previsível e o payload do catálogo nunca quebra por causa de uma spec
 * malformada.
 */

/** Converte um valor escalar em string; objetos/arrays viram string vazia. */
export function str(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'boolean') return value ? '1' : ''
  return ''
}

/** `str()` com `trim()` — o caso mais comum para descrições e rótulos. */
export function trimmed(value: unknown): string {
  return str(value).trim()
}

/**
 * Avalia "verdade" no estilo de specs frouxas: `false`, `0`, `''`, `'0'`,
 * `null`, `undefined` e coleções vazias contam como `false`.
 */
export function bool(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') return value !== '' && value !== '0'
  if (Array.isArray(value)) return value.length > 0
  if (value !== null && typeof value === 'object') return Object.keys(value).length > 0
  return false
}

/**
 * Normaliza para lista iterável por valor. Arrays passam direto; objetos viram
 * seus valores (specs às vezes usam mapas onde a lista era esperada); escalares
 * são embrulhados; ausência vira lista vazia.
 */
export function toList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (value === null || value === undefined) return []
  if (typeof value === 'object') return Object.values(value as Record<string, unknown>)
  return [value]
}

/** Normaliza para mapa iterável por chave/valor; não-objetos viram `{}`. */
export function toRecord(value: unknown): Record<string, unknown> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return {}
}

/** Lista de strings (cada item coagido via `str`), preservando vazios. */
export function strList(value: unknown): string[] {
  return toList(value).map(str)
}

/**
 * Lista de strings sem entradas "vazias" (`''` e `'0'`), espelhando o descarte
 * de valores falsy aplicado a listas de governança (policies/quotas/SLAs).
 */
export function strListCompact(value: unknown): string[] {
  return strList(value).filter((item) => item !== '' && item !== '0')
}
