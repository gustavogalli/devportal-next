// Build-time: gera src/lib/content/apidocs.ts a partir do TSV de migração.
// Esse arquivo TS é importado por catalogService.ts (não há mais HTTP Drupal).
const fs = require('fs')
const path = require('path')

function slugify(s) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function stripHtml(html) {
  return (html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

const tsv = fs.readFileSync(process.argv[2] || '/tmp/apidoc.tsv', 'utf8')
const lines = tsv.split('\n').filter((l) => l && /^\d/.test(l))

const items = []
for (const line of lines) {
  const cols = line.split('\t')
  if (cols.length < 5) continue
  // Schema esperado: nid \t title \t body \t alias \t productsCsv [\t status \t hasSpec]
  const [nid, title, body, alias, productsStr, statusStr, hasSpecStr] = cols
  const slug = slugify(title)
  const summary = stripHtml(body).slice(0, 320)
  const products = (productsStr || '').split(',').filter(Boolean)
  items.push({
    nid: Number(nid),
    title,
    slug,
    summary,
    body: stripHtml(body),
    apiProducts: products,
    legacyAlias: alias,
    isPublished: statusStr === undefined ? true : statusStr === '1',
    hasSpec: hasSpecStr === '1',
  })
}

const out = path.join(__dirname, '..', 'src', 'lib', 'content', 'apidocs.ts')
fs.mkdirSync(path.dirname(out), { recursive: true })

const ts =
  '// AUTO-GERADO por scripts/generate-apidocs-ts.cjs — não editar manualmente.\n' +
  '// Fonte: content/apis/*.mdx (editáveis), regenerado via `node scripts/generate-apidocs-ts.cjs`.\n' +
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
  ' as const\n'

fs.writeFileSync(out, ts)
console.log('✅ ' + out + ' (' + items.length + ' items)')
