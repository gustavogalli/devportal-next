// One-time migration: lê /tmp/apidoc.tsv (export do Drupal MySQL) e gera
// content/apis/<slug>.mdx para cada nó. Após executar, drupal.ts deixa de
// ser necessário pra catalog/products/etc. Phase 6.2 migration step.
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

const tsvPath = process.argv[2] || '/tmp/apidoc.tsv'
const outDir = process.argv[3] || path.join(__dirname, '..', 'content', 'apis')
fs.mkdirSync(outDir, { recursive: true })

const tsv = fs.readFileSync(tsvPath, 'utf8')
const lines = tsv.split('\n').filter((l) => l && /^\d/.test(l))

let count = 0
for (const line of lines) {
  const cols = line.split('\t')
  if (cols.length < 5) continue
  const [nid, title, body, alias, productsStr] = cols
  const slug = slugify(title)
  const summary = stripHtml(body).slice(0, 280)
  const products = (productsStr || '').split(',').filter(Boolean)
  const safeTitle = title.replace(/'/g, "''")
  const safeSummary = summary.replace(/'/g, "''")
  const productsYaml =
    products.length > 0
      ? '[' + products.map((p) => "'" + p + "'").join(', ') + ']'
      : '[]'
  const front = [
    '---',
    'nid: ' + nid,
    "title: '" + safeTitle + "'",
    'slug: ' + slug,
    "summary: '" + safeSummary + "'",
    'apiProducts: ' + productsYaml,
    'drupalAlias: ' + (alias || '/'),
    '---',
    '',
  ]
  const md = stripHtml(body) || 'Documentação em construção.'
  fs.writeFileSync(path.join(outDir, slug + '.mdx'), front.join('\n') + md + '\n')
  console.log('✅ ' + slug + '.mdx (nid=' + nid + ')')
  count++
}
console.log('\nTotal: ' + count + ' apidocs migrados.')
