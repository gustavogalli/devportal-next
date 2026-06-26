// AUTO-GERADO por scripts/generate-apidocs-from-mdx.cjs — não editar manualmente.
// Fonte: content/apis/*.mdx (editáveis) + content/openapi/hml/apigee/<slug>/openapi.json.
// Regenera via `node scripts/generate-apidocs-from-mdx.cjs`.
// Substitui o antigo Drupal JSON:API HTTP fetch (drupal.ts) — agora local + buildtime.

export type Apidoc = {
  nid: number
  title: string
  slug: string
  summary: string
  body: string
  apiProducts: string[]
  legacyAlias: string
  isPublished: boolean
  hasSpec: boolean
}

export const apidocs: readonly Apidoc[] = [
  {
    "nid": 47,
    "title": "VINC FHIR Delivery",
    "slug": "vinc-fhir-delivery",
    "summary": "API de entrega FHIR para resultados publicada no Apigee HML. Fonte da publicacao: bundle Apigee HML vinc-fhir-delivery revisao 92. API products: resultados-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: GET /vinc-fhir-delivery/v2/bund",
    "body": "API de entrega FHIR para resultados publicada no Apigee HML. Fonte da publicacao: bundle Apigee HML vinc-fhir-delivery revisao 92. API products: resultados-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: GET /vinc-fhir-delivery/v2/bundle. Headers e seguranca documentados conforme policies do proxy/produto: Authorization Bearer quando aplicavel, x-api-key quando o API product exige chave, x-clientid, x-traceid e ipaddress quando encaminhados ao backend. Esta publicacao e HML e nao altera PRD.",
    "apiProducts": [
      "vinc-fhir-delivery"
    ],
    "legacyAlias": "/api/47",
    "isPublished": true,
    "hasSpec": true
  },
  {
    "nid": 48,
    "title": "VINC Inbound API Consent",
    "slug": "vinc-inbound-api-consent",
    "summary": "API de entrada de consentimento FHIR publicada no Apigee HML. Fonte da publicacao: bundle Apigee HML vinc-inbound-api-consent revisao 83. API products: resultados-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: POST /vinc-inbound-api-c",
    "body": "API de entrada de consentimento FHIR publicada no Apigee HML. Fonte da publicacao: bundle Apigee HML vinc-inbound-api-consent revisao 83. API products: resultados-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: POST /vinc-inbound-api-consent/v2/fhir/consent. Headers e seguranca documentados conforme policies do proxy/produto: Authorization Bearer quando aplicavel, x-api-key quando o API product exige chave, x-clientid, x-traceid e ipaddress quando encaminhados ao backend. Esta publicacao e HML e nao altera PRD.",
    "apiProducts": [
      "vinc-inbound-api-consent"
    ],
    "legacyAlias": "/api/48",
    "isPublished": true,
    "hasSpec": true
  },
  {
    "nid": 49,
    "title": "VINC Interop API Exams",
    "slug": "vinc-interop-api-exams",
    "summary": "API de interoperabilidade de exames/laudos publicada no Apigee HML. Fonte da publicacao: bundle Apigee HML vinc-interop-api-exams revisao 83. API products: vinc-interop-api-exams-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: POST /vi",
    "body": "API de interoperabilidade de exames/laudos publicada no Apigee HML. Fonte da publicacao: bundle Apigee HML vinc-interop-api-exams revisao 83. API products: vinc-interop-api-exams-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: POST /vinc-interop-api-exams/v2/laudos/base64. Headers e seguranca documentados conforme policies do proxy/produto: Authorization Bearer quando aplicavel, x-api-key quando o API product exige chave, x-clientid, x-traceid e ipaddress quando encaminhados ao backend. Esta publicacao e HML e nao altera PRD.",
    "apiProducts": [
      "vinc-interop-api-exams"
    ],
    "legacyAlias": "/api/49",
    "isPublished": true,
    "hasSpec": true
  },
  {
    "nid": 50,
    "title": "Keycloak Access Token POC",
    "slug": "keycloak-access-token-poc",
    "summary": "API de suporte para validar access token do Keycloak no ambiente HML. Fonte da publicacao: bundle Apigee HML keycloak-access-token-poc revisao 26. API products: keycloak-access-token-poc-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: ",
    "body": "API de suporte para validar access token do Keycloak no ambiente HML. Fonte da publicacao: bundle Apigee HML keycloak-access-token-poc revisao 26. API products: keycloak-access-token-poc-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: GET /keycloak-access-token-poc/validate. Headers e seguranca documentados conforme policies do proxy/produto: Authorization Bearer quando aplicavel, x-api-key quando o API product exige chave, x-clientid, x-traceid e ipaddress quando encaminhados ao backend. Esta publicacao e HML e nao altera PRD.",
    "apiProducts": [],
    "legacyAlias": "/api/50",
    "isPublished": true,
    "hasSpec": true
  },
  {
    "nid": 51,
    "title": "NPAC WebPlatform API MDI",
    "slug": "npac-webplatform-api-mdi",
    "summary": "API REST de agendamento e orquestracao NPAC WebPlatform MDI publicada no Apigee HML. Fonte da publicacao: bundle Apigee HML npac-webplatform-api-mdi revisao 62. API products: agendamento-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: ",
    "body": "API REST de agendamento e orquestracao NPAC WebPlatform MDI publicada no Apigee HML. Fonte da publicacao: bundle Apigee HML npac-webplatform-api-mdi revisao 62. API products: agendamento-product (public). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: POST /webplatform/mdi/auth/refresh; GET /webplatform/mdi/available-days; GET /webplatform/mdi/available-hours; POST /webplatform/mdi/schedule/effectivate; POST /webplatform/mdi/schedule/start; DELETE /webplatform/mdi/scheduling/{bookingId}; POST /webplatform/mdi/send-prescription; GET /webplatform/mdi/units-availability. Headers e seguranca documentados conforme policies do proxy/produto: Authorization Bearer quando aplicavel, x-api-key quando o API product exige chave, x-clientid, x-traceid e ipaddress quando encaminhados ao backend. Esta publicacao e HML e nao altera PRD.",
    "apiProducts": [],
    "legacyAlias": "/api/51",
    "isPublished": true,
    "hasSpec": true
  },
  {
    "nid": 53,
    "title": "Token Service",
    "slug": "token-service",
    "summary": "API de suporte para emissao de token OAuth2/JWT e JWKS no ambiente HML. Fonte da publicacao: bundle Apigee HML token-service revisao 63. API products: token-service-product (private). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: POST /oauth2/token; G",
    "body": "API de suporte para emissao de token OAuth2/JWT e JWKS no ambiente HML. Fonte da publicacao: bundle Apigee HML token-service revisao 63. API products: token-service-product (private). Gateway HML: https://api-gateway-01-hml.dasa.com.br. Operacoes publicadas: POST /oauth2/token; GET /jwks. Headers e seguranca documentados conforme policies do proxy/produto: Authorization Bearer quando aplicavel, x-api-key quando o API product exige chave, x-clientid, x-traceid e ipaddress quando encaminhados ao backend. Esta publicacao e HML e nao altera PRD.",
    "apiProducts": [],
    "legacyAlias": "/api/53",
    "isPublished": true,
    "hasSpec": true
  },
  {
    "nid": 54,
    "title": "Teste Petstore 3.0 arquivo",
    "slug": "teste-petstore-3-0-arquivo",
    "summary": "",
    "body": "Documentação em construção.",
    "apiProducts": [],
    "legacyAlias": "/api/54",
    "isPublished": true,
    "hasSpec": false
  }
]
