import { NextResponse } from 'next/server'
import { listApiProducts } from '@/lib/apigee'

// PHASE 2 WAVE 0 — SPIKE. NÃO É PRODUÇÃO.
//
// Objetivo: provar end-to-end que (a) Application Default Credentials acha o
// Service Account, (b) `roles/apigee.environmentAdmin` cobre `apiproducts.list`,
// (c) URL/auth/timeout do client em `src/lib/apigee.ts` funcionam contra o
// org `prj-apigee-diag-prd` real.
//
// **GATING DE SEGURANÇA (Phase 1.4):** este handler retorna 404 quando
// `NODE_ENV === 'production'`. Sem isso, se o devportal-next for deployado
// em Cloud Run com a rota presente, qualquer cliente HTTP poderia chamar
// e ver os products do Apigee sem auth do portal. O 404 evita o disclosure
// mesmo se esquecermos de deletar a pasta `src/app/api/spike/` antes do
// primeiro deploy (FU lembrete: deletar pasta em Phase 6 cutover).
//
// (Atenção: `_spike` com underscore vira **private folder** no App Router
// e a rota NÃO é registrada. Por isso o diretório é `spike/` sem underscore.)
//
// Como rodar:
//   1) Gerar SA key: `gcloud iam service-accounts keys create /tmp/sa-apigee-spike.json \
//        --iam-account=sa-apigee-deployer@prj-apigee-diag-prd.iam.gserviceaccount.com`
//   2) `export GOOGLE_APPLICATION_CREDENTIALS=/tmp/sa-apigee-spike.json`
//   3) `export APIGEE_ORG=prj-apigee-diag-prd`
//   4) `npm run dev`
//   5) `curl -s http://localhost:3000/api/spike/apigee/products | jq`
//   6) `rm /tmp/sa-apigee-spike.json` (não commitar!)
//
// Runbook completo: `docs/migration-drupal-react/_meta/phase-2-wave-0-spike-runbook.md`.

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const SPIKE_BLOCKED_IN_PRODUCTION = new NextResponse(null, { status: 404 })

export async function GET(): Promise<NextResponse> {
  if (process.env.NODE_ENV === 'production') {
    return SPIKE_BLOCKED_IN_PRODUCTION
  }

  try {
    const result = await listApiProducts({ expand: true, count: 100 })
    const products = result.apiProduct ?? []
    return NextResponse.json(
      {
        ok: true,
        spike: 'phase-2-wave-0-apigee-products',
        count: products.length,
        productNames: products.map((p) => p.name),
        firstThree: products.slice(0, 3),
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[spike/apigee/products]', message)
    return NextResponse.json(
      {
        ok: false,
        spike: 'phase-2-wave-0-apigee-products',
        error: message,
        hint:
          'Verificar GOOGLE_APPLICATION_CREDENTIALS, APIGEE_ORG e roles/apigee.environmentAdmin no SA.',
      },
      { status: 502 },
    )
  }
}
