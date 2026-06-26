import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { apidocs } from './content/apidocs'
import { getApiDocByIdOrSlug, listApiDocsForAdmin } from './apiDocsStore'
import { listServerUrls, parseSpec, type OpenApiSpec } from './sandbox/specUtils'

type CatalogSpecRef = {
  id: string
  slug: string
  title?: string
}

export type OpenApiRegistryEntry = {
  nid: number
  slug: string
  title: string
  filePath: string
  serverUrls: string[]
  pathCount: number
}

type RegistryDirent = {
  name: string
  isDirectory(): boolean
}

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9._-]*$/
const DEFAULT_REGISTRY_DIR = path.join(
  process.cwd(),
  'content',
  'openapi',
  'hml',
  'apigee',
)

function registryRoot(): string {
  return process.env.OPENAPI_REGISTRY_DIR || DEFAULT_REGISTRY_DIR
}

function safeSlug(slug: string): string | null {
  const normalized = slug.trim().toLowerCase()
  if (!SAFE_SLUG_RE.test(normalized)) return null
  return normalized
}

function resolveCatalogSlug(ref: CatalogSpecRef): string | null {
  const direct = safeSlug(ref.slug)
  if (!direct) return null

  const doc = apidocs.find(
    (entry) => String(entry.nid) === ref.id || entry.slug === direct,
  )
  if (!doc) return direct
  if (!doc.hasSpec) return null
  return safeSlug(doc.slug)
}

function specPathForSlug(slug: string): string {
  return path.join(registryRoot(), slug, 'openapi.json')
}

async function readSpecFile(filePath: string): Promise<OpenApiSpec | null> {
  let content: string
  try {
    content = await readFile(filePath, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
  return parseSpec(content)
}

export async function loadOpenApiSpecForCatalogItem(
  ref: CatalogSpecRef,
): Promise<OpenApiSpec | null> {
  const stored = await getApiDocByIdOrSlug(ref.id, ref.slug)
  if (stored?.openapiSpec) return parseSpec(stored.openapiSpec)

  const slug = resolveCatalogSlug(ref)
  if (!slug) return null
  return readSpecFile(specPathForSlug(slug))
}

export async function listOpenApiRegistryEntries(): Promise<OpenApiRegistryEntry[]> {
  const storedDocs = await listApiDocsForAdmin()
  const entriesBySlug = new Map<string, OpenApiRegistryEntry>()

  for (const doc of storedDocs) {
    if (!doc.hasSpec || !doc.openapiSpec) continue
    const slug = safeSlug(doc.slug)
    if (!slug) continue
    const spec = parseSpec(doc.openapiSpec)
    if (!spec) continue
    entriesBySlug.set(slug, {
      nid: Number.parseInt(doc.id, 10),
      slug,
      title: doc.title,
      filePath: `mysql:api_docs:${doc.storageId}`,
      serverUrls: listServerUrls(spec),
      pathCount: Object.keys(spec.paths ?? {}).length,
    })
  }

  let dirents: RegistryDirent[]
  try {
    dirents = await readdir(registryRoot(), { withFileTypes: true })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw err
  }

  for (const dirent of dirents) {
    if (!dirent.isDirectory()) continue
    const slug = safeSlug(dirent.name)
    if (!slug) continue
    const doc = apidocs.find((entry) => entry.slug === slug)
    if (!doc?.hasSpec) continue
    const filePath = specPathForSlug(slug)
    const spec = await readSpecFile(filePath)
    if (!spec) continue
    if (entriesBySlug.has(slug)) continue
    entriesBySlug.set(slug, {
      nid: doc.nid,
      slug,
      title: doc.title,
      filePath,
      serverUrls: listServerUrls(spec),
      pathCount: Object.keys(spec.paths ?? {}).length,
    })
  }

  return [...entriesBySlug.values()].sort((a, b) => a.nid - b.nid)
}
