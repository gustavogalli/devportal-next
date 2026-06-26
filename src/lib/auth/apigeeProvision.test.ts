import { describe, expect, it, vi } from 'vitest'
import { provisionApigeeDeveloper } from './apigeeProvision'

describe('provisionApigeeDeveloper', () => {
  it('provisiona o developer com username informado', async () => {
    const create = vi.fn(async () => ({ developerId: 'dev-9', email: 'a@x.com' }))
    const result = await provisionApigeeDeveloper(
      { email: 'a@x.com', username: 'alice', firstName: 'Alice', lastName: 'Silva' },
      { create },
    )
    expect(result).toEqual({ provisioned: true, developerId: 'dev-9' })
    expect(create).toHaveBeenCalledWith({
      email: 'a@x.com',
      userName: 'alice',
      firstName: 'Alice',
      lastName: 'Silva',
    })
  })

  it('deriva o userName do email quando username ausente', async () => {
    const create = vi.fn(async () => ({ developerId: 'dev-1' }))
    await provisionApigeeDeveloper({ email: 'joao.souza@x.com' }, { create })
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ userName: 'joao.souza', firstName: '', lastName: '' }),
    )
  })

  it('fail-soft: erro do Apigee não lança, retorna provisioned=false', async () => {
    const create = vi.fn(async () => {
      throw new Error('apigee 503')
    })
    const result = await provisionApigeeDeveloper({ email: 'a@x.com' }, { create })
    expect(result).toEqual({ provisioned: false, error: 'apigee 503' })
  })
})
