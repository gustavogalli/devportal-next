// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { InMemoryRoleStore, RoleStoreError, roleMachineName } from './rolesStore'
import { PERMISSION_KEYS, isValidPermissionKey, permissionsByGroup } from './permissions'

describe('permissions catalog', () => {
  it('isValidPermissionKey', () => {
    expect(isValidPermissionKey('content.create')).toBe(true)
    expect(isValidPermissionKey('inexistente')).toBe(false)
  })
  it('permissionsByGroup agrupa preservando ordem', () => {
    const groups = permissionsByGroup()
    expect(groups.some((g) => g.group === 'Conteúdo')).toBe(true)
    // Toda permissão pertence a exatamente um grupo.
    const total = groups.reduce((n, g) => n + g.permissions.length, 0)
    expect(total).toBe(PERMISSION_KEYS.length)
  })
})

describe('roleMachineName', () => {
  it('snake_case sem acentos', () => {
    expect(roleMachineName('Editor de Conteúdo')).toBe('editor_de_conteudo')
  })
})

describe('InMemoryRoleStore', () => {
  let store: InMemoryRoleStore
  beforeEach(() => {
    store = new InMemoryRoleStore()
  })

  it('vem com os 3 papéis de sistema; administrator tem todas as permissões', async () => {
    const roles = await store.list()
    const names = roles.map((r) => r.machineName)
    expect(names).toEqual(expect.arrayContaining(['anonymous', 'authenticated', 'administrator']))
    const admin = roles.find((r) => r.machineName === 'administrator')!
    expect(admin.isSystem).toBe(true)
    expect(admin.permissions).toEqual(expect.arrayContaining([...PERMISSION_KEYS]))
  })

  it('cria papel custom com machineName derivado e permissões saneadas', async () => {
    const role = await store.create({
      label: 'Editor',
      permissions: ['content.create', 'content.edit', 'permissao.invalida'],
    })
    expect(role.machineName).toBe('editor')
    expect(role.isSystem).toBe(false)
    // chave inválida é descartada
    expect(role.permissions).toEqual(['content.create', 'content.edit'])
  })

  it('label vazio → 422', async () => {
    await expect(store.create({ label: '' })).rejects.toMatchObject({ statusCode: 422 })
  })

  it('machineName custom único (colisão recebe sufixo)', async () => {
    const a = await store.create({ label: 'Revisor' })
    const b = await store.create({ label: 'Revisor' })
    expect(a.machineName).toBe('revisor')
    expect(b.machineName).toBe('revisor_2')
  })

  it('update altera permissões de papel custom', async () => {
    const role = await store.create({ label: 'Editor', permissions: ['content.create'] })
    const updated = await store.update(role.id, { permissions: ['content.create', 'content.moderate'] })
    expect(updated.permissions).toEqual(['content.create', 'content.moderate'])
  })

  it('administrator mantém todas as permissões mesmo se o update tentar reduzir', async () => {
    const admin = (await store.list()).find((r) => r.machineName === 'administrator')!
    const updated = await store.update(admin.id, { permissions: ['content.view'] })
    expect(updated.permissions).toEqual(expect.arrayContaining([...PERMISSION_KEYS]))
    expect(updated.permissions.length).toBe(PERMISSION_KEYS.length)
  })

  it('papéis de sistema não podem ser excluídos → 422', async () => {
    const admin = (await store.list()).find((r) => r.machineName === 'administrator')!
    await expect(store.remove(admin.id)).rejects.toMatchObject({ statusCode: 422 })
  })

  it('exclui papel custom; 404 inexistente', async () => {
    const role = await store.create({ label: 'Temp' })
    await store.remove(role.id)
    expect(await store.getById(role.id)).toBeNull()
    await expect(store.remove('nope')).rejects.toBeInstanceOf(RoleStoreError)
    await expect(store.remove('nope')).rejects.toMatchObject({ statusCode: 404 })
  })
})
