import { createDeveloper } from '../apigee'
import { normalizeUsername } from './usernameNormalize'

// Provisionamento do developer Apigee no cadastro (REG-APIGEE-DEVELOPER-PROVISION).
//
// Ordem dos hooks de presave (#28 HOOK-MODIMPL-ALTER-PRESAVE-ORDER):
//   1) normalizar o username (normalizeUsername)
//   2) validar + hash da senha
//   3) gravar a conta (store.create)
//   4) provisionar o developer Apigee POR ÚLTIMO
// Espelha o module_implements_alter do portal, que força o provisionamento da
// conta no Apigee a rodar depois da normalização do username.
//
// ⚠️ NÃO está ligado ao register em runtime: a escrita real depende do write-side
// do register (hoje 503) e da liberação do owner para escrever no Apigee. Aqui é
// código pronto + testado com mock (fail-soft).

export type ProvisionResult = { provisioned: boolean; developerId?: string; error?: string }

export type ProvisionUser = {
  email: string
  username?: string | null
  firstName?: string | null
  lastName?: string | null
}

export async function provisionApigeeDeveloper(
  user: ProvisionUser,
  deps: { create?: typeof createDeveloper } = {},
): Promise<ProvisionResult> {
  const create = deps.create ?? createDeveloper
  try {
    const developer = await create({
      email: user.email,
      userName: (user.username ?? '').trim() || normalizeUsername(null, user.email),
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
    })
    return { provisioned: true, developerId: developer.developerId }
  } catch (err) {
    // Fail-soft: uma falha de provisionamento não derruba o cadastro — o owner
    // reconcilia o developer depois (parity com o hook best-effort do portal).
    const message = err instanceof Error ? err.message : String(err)
    return { provisioned: false, error: message }
  }
}
