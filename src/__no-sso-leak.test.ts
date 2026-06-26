import { describe, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Wave 13 follow-up (2026-06-16) — owner cravou: SEM SSO, SEM OIDC, SEM SAML.
// Q-FE-AUTH-01 V3 + Q-ARCH-03 ANSWERED-DEPRECATED.
//
// Unit-level grep guard sobre arquivos .tsx/.mdx/.md em src/app/. Defesa contra
// regressão futura — se alguém adicionar SSO/OIDC/SAML por engano, este test
// trava o commit.

const FORBIDDEN_PATTERNS = [
  /\bSSO\b/,
  /\bOIDC\b/,
  /\bSAML\b/,
  /\bIdP\b/,
  /Drupal SSO/i,
  /SSO corporativo/i,
  /ACESSO CORPORATIVO/i,
  /aguardando configura[cç][aã]o/i,
]

// Whitelist arquivos que podem MENCIONAR (em comentários históricos) os termos
// — não impactam UI renderizada.
const ALLOWED_FILES_WITH_TERMS: string[] = [
  // Comentários de auth.ts referenciam histórico (sem renderizar SSO).
  // Adicionar aqui se needed.
]

function listFiles(dir: string, extensions: string[]): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith('.') || entry === 'node_modules') continue
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      out.push(...listFiles(full, extensions))
    } else if (extensions.some((ext) => entry.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

const SRC_DIR = join(__dirname, 'app')

describe('No SSO/OIDC/SAML/IdP em src/app/ (Wave 13 guard)', () => {
  const files = listFiles(SRC_DIR, ['.tsx', '.mdx', '.md'])

  for (const file of files) {
    if (ALLOWED_FILES_WITH_TERMS.includes(file)) continue
    if (file.endsWith('.test.tsx') || file.endsWith('.test.ts')) continue
    const rel = file.replace(SRC_DIR, 'src/app')

    it(`${rel} não contém SSO/OIDC/SAML/IdP em palavras completas`, () => {
      const content = readFileSync(file, 'utf-8')
      for (const pattern of FORBIDDEN_PATTERNS) {
        const match = content.match(pattern)
        if (match) {
          throw new Error(
            `${rel} contém termo proibido "${match[0]}". ` +
              `Q-FE-AUTH-01 V3: sem SSO/OIDC/SAML. Remover ou adicionar ao whitelist.`,
          )
        }
      }
    })
  }
})
