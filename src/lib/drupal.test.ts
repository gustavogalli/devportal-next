import { describe, expect, it } from 'vitest'
import { drupalJsonApiGet } from './drupal'

describe('drupalJsonApiGet retired runtime guard', () => {
  it('falha fechado se codigo novo tentar chamar Drupal JSON:API', async () => {
    await expect(drupalJsonApiGet()).rejects.toThrow(/removido do Node BFF HML/)
  })
})
