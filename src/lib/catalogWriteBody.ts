// Resolve o corpo de escrita do catálogo admin a partir de JSON OU de
// multipart/form-data (upload de arquivo de spec + campos do formulário).
// Mantém a forma esperada pelo schema do store (openapiSpec como texto,
// apiProducts/categories como arrays, isPublished como boolean).

const SCALAR_FIELDS = ['title', 'slug', 'summary', 'body', 'imageUrl'] as const
const ARRAY_FIELDS = ['apiProducts', 'categories'] as const

function isTruthyFlag(value: string): boolean {
  return value === 'true' || value === '1' || value === 'on'
}

async function parseMultipart(request: Request): Promise<Record<string, unknown>> {
  const form = await request.formData()
  const body: Record<string, unknown> = {}

  // Spec: aceita arquivo (campo `spec`/`openapiSpec`/`file`) ou texto. Duck-typing
  // por `.text()` em vez de `instanceof File` — robusto a globals divergentes.
  const specEntry = form.get('spec') ?? form.get('openapiSpec') ?? form.get('file')
  if (typeof specEntry === 'string') {
    if (specEntry.trim() !== '') body.openapiSpec = specEntry
  } else if (specEntry && typeof (specEntry as Blob).text === 'function') {
    body.openapiSpec = await (specEntry as Blob).text()
  }

  for (const field of SCALAR_FIELDS) {
    const value = form.get(field)
    if (typeof value === 'string') body[field] = value
  }

  for (const field of ARRAY_FIELDS) {
    const all = form.getAll(field).filter((value): value is string => typeof value === 'string')
    if (all.length > 0) body[field] = all
  }

  const published = form.get('isPublished')
  if (typeof published === 'string') body.isPublished = isTruthyFlag(published)

  return body
}

/**
 * Lê o corpo de um POST de escrita do catálogo. Para `multipart/form-data`,
 * extrai o arquivo/texto da spec e coage os campos; senão, faz `request.json()`.
 * Lança em corpo inválido (caller traduz para 400).
 */
export async function parseCatalogWriteBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? ''
  if (contentType.includes('multipart/form-data')) {
    return parseMultipart(request)
  }
  return request.json()
}
