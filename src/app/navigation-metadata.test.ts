import { describe, expect, it } from 'vitest'
import { metadata as dashboard } from './dashboard/page'
import { metadata as apps } from './apps/page'
import { metadata as appDetail } from './apps/[app]/page'
import { metadata as products } from './products/page'
import { metadata as profile } from './profile/page'
import { metadata as verifyEmail } from './verify-email/page'
import { metadata as resetPassword } from './reset-password/page'
import { metadata as signin } from './signin/layout'
import { metadata as signup } from './signup/layout'
import { metadata as forgotPassword } from './forgot-password/layout'
import { metadata as adminLayout } from './admin/layout'
import { metadata as adminOverview } from './admin/page'
import { metadata as adminCatalog } from './admin/catalog/page'
import { metadata as adminCatalogNew } from './admin/catalog/new/page'
import { metadata as adminCatalogEdit } from './admin/catalog/[id]/edit/page'
import { metadata as adminConfig } from './admin/config/page'
import { metadata as adminContent } from './admin/content/page'
import { metadata as adminContentNew } from './admin/content/new/page'
import { metadata as adminContentEdit } from './admin/content/[id]/edit/page'
import { metadata as adminPartnerAccess } from './admin/partner-access/page'
import { metadata as adminPlatformSync } from './admin/platform-sync/page'
import { metadata as adminUsers } from './admin/users/page'

// Metadata de navegação (F5.3 / auditoria Next 16 #44/#45/#46): cada página
// voltada ao desenvolvedor tem um título de aba descritivo. O template do root
// layout ('%s — Portal do Desenvolvedor DASA') completa a marca; aqui validamos
// o segmento %s. Páginas client (signin/signup/forgot-password) expõem o título
// via layout de segmento, pois 'use client' não pode exportar metadata.
describe('metadata de navegação por página', () => {
  it.each([
    ['dashboard', dashboard, 'Painel'],
    ['apps', apps, 'Meus apps'],
    ['apps/[app]', appDetail, 'Detalhes do app'],
    ['products', products, 'API Products'],
    ['profile', profile, 'Meu perfil'],
    ['verify-email', verifyEmail, 'Verificar e-mail'],
    ['reset-password', resetPassword, 'Redefinir senha'],
    ['signin', signin, 'Entrar'],
    ['signup', signup, 'Criar conta'],
    ['forgot-password', forgotPassword, 'Recuperar senha'],
  ])('%s expõe title "%s"', (_name, meta, title) => {
    expect(meta?.title).toBe(title)
  })
})

// Admin (auditoria Next 16 #114): o layout define o template "Admin · %s" e cada
// página exporta só o segmento curto (→ "Admin · Catálogo — Portal…" em runtime).
describe('metadata das rotas admin', () => {
  it('o layout admin define o template "Admin · %s"', () => {
    expect(adminLayout?.title).toMatchObject({
      template: 'Admin · %s — Portal do Desenvolvedor DASA',
    })
  })

  it.each([
    ['admin', adminOverview, 'Visão geral'],
    ['admin/catalog', adminCatalog, 'Catálogo'],
    ['admin/catalog/new', adminCatalogNew, 'Novo item do catálogo'],
    ['admin/catalog/[id]/edit', adminCatalogEdit, 'Editar item do catálogo'],
    ['admin/config', adminConfig, 'Configurações'],
    ['admin/content', adminContent, 'Conteúdo'],
    ['admin/content/new', adminContentNew, 'Novo conteúdo'],
    ['admin/content/[id]/edit', adminContentEdit, 'Editar conteúdo'],
    ['admin/partner-access', adminPartnerAccess, 'Partner Access'],
    ['admin/platform-sync', adminPlatformSync, 'Platform Sync'],
    ['admin/users', adminUsers, 'Pessoas'],
  ])('%s expõe título curto "%s"', (_name, meta, title) => {
    expect(meta?.title).toBe(title)
  })
})
