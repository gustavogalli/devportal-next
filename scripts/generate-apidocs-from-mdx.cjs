// Build-time: gera src/lib/content/apidocs.ts a partir de content/apis/*.mdx.
//
// Fonte de verdade = os .mdx editáveis (frontmatter com slug autoritativo).
// Substitui o antigo generate-apidocs-ts.cjs (que lia um TSV de migração já
// inexistente e derivava o slug via slugify(title), divergindo do slug real).
//
// `hasSpec` é derivado da existência de content/openapi/hml/apigee/<slug>/openapi.json.
// O arquivo TS resultante é importado por apiDocsStore.ts e openapiRegistry.ts
// (sem HTTP Drupal — local + buildtime).
//
// Uso: node scripts/generate-apidocs-from-mdx.cjs
const fs = require('fs')
const path = require('path')
const yaml = require('js-yaml')

const ROOT = path.join(__dirname, '..')
const APIS_DIR = path.join(ROOT, 'content', 'apis')
const SPEC_ROOT = path.join(ROOT, 'content', 'openapi', 'hml', 'apigee')
const OUT = path.join(ROOT, 'src', 'lib', 'content', 'apidocs.ts')

function stripHtml(html) {
  return (html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

function parseMdx(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!m) throw new Error('frontmatter ausente')
  return { fm: yaml.load(m[1]) || {}, body: m[2] || '' }
}

function hasLocalSpec(slug) {
  return fs.existsSync(path.join(SPEC_ROOT, slug, 'openapi.json'))
}

const items = fs
  .readdirSync(APIS_DIR)
  .filter((f) => f.endsWith('.mdx'))
  .map((file) => {
    const { fm, body } = parseMdx(fs.readFileSync(path.join(APIS_DIR, file), 'utf8'))
    const slug = String(fm.slug)
    return {
      nid: Number(fm.nid),
      title: String(fm.title),
      slug,
      summary: typeof fm.summary === 'string' ? fm.summary : '',
      body: stripHtml(body),
      apiProducts: Array.isArray(fm.apiProducts) ? fm.apiProducts.map(String) : [],
      legacyAlias: fm.drupalAlias ? String(fm.drupalAlias) : '',
      // Sem campo status no frontmatter => publicado (catálogo HML vivo).
      isPublished: fm.status === undefined ? true : fm.status === '1' || fm.status === 1 || fm.status === true,
      hasSpec: hasLocalSpec(slug),
    }
  })
  .sort((a, b) => a.nid - b.nid)

const ts =
  '// AUTO-GERADO por scripts/generate-apidocs-from-mdx.cjs — não editar manualmente.\n' +
  '// Fonte: content/apis/*.mdx (editáveis) + content/openapi/hml/apigee/<slug>/openapi.json.\n' +
  '// Regenera via `node scripts/generate-apidocs-from-mdx.cjs`.\n' +
  '// Substitui o antigo Drupal JSON:API HTTP fetch (drupal.ts) — agora local + buildtime.\n\n' +
  'export type Apidoc = {\n' +
  '  nid: number\n' +
  '  title: string\n' +
  '  slug: string\n' +
  '  summary: string\n' +
  '  body: string\n' +
  '  apiProducts: string[]\n' +
  '  legacyAlias: string\n' +
  '  isPublished: boolean\n' +
  '  hasSpec: boolean\n' +
  '}\n\n' +
  'export const apidocs: readonly Apidoc[] = ' +
  JSON.stringify(items, null, 2) +
  '\n'

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, ts)
console.log('✅ ' + OUT + ' (' + items.length + ' items)')
for (const it of items) {
  console.log(`   nid ${it.nid}\t${it.slug}\thasSpec=${it.hasSpec}\tpublished=${it.isPublished}`)
}
