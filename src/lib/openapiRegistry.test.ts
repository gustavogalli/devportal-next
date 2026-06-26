import { describe, expect, it } from 'vitest'
import {
  loadOpenApiSpecForCatalogItem,
  listOpenApiRegistryEntries,
} from './openapiRegistry'

describe('openapiRegistry HML', () => {
  it('carrega spec HML por nid/slug do catalogo sem depender de Drupal', async () => {
    const spec = await loadOpenApiSpecForCatalogItem({
      id: '47',
      slug: 'vinc-fhir-delivery',
      title: 'VINC FHIR Delivery',
    })

    expect(spec?.servers?.[0]?.url).toBe('https://api-gateway-01-hml.dasa.com.br')
    expect(spec?.paths).toHaveProperty('/vinc-fhir-delivery/v2/bundle')
  })

  it('retorna null quando item do catalogo nao possui spec local publicada', async () => {
    await expect(
      loadOpenApiSpecForCatalogItem({
        id: '46',
        slug: 'mdm-teste',
        title: 'MDM Teste',
      }),
    ).resolves.toBeNull()
  })

  it('bloqueia slug invalido para impedir path traversal no registry', async () => {
    await expect(
      loadOpenApiSpecForCatalogItem({
        id: '47',
        slug: '../vinc-fhir-delivery',
        title: 'malicioso',
      }),
    ).resolves.toBeNull()
  })

  it('lista specs HML com metadados suficientes para API Experience', async () => {
    const entries = await listOpenApiRegistryEntries()

    expect(entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          nid: 47,
          slug: 'vinc-fhir-delivery',
          title: 'VINC FHIR Delivery',
          pathCount: 1,
          serverUrls: ['https://api-gateway-01-hml.dasa.com.br'],
        }),
      ]),
    )
  })
})
