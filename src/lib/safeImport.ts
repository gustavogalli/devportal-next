/**
 * safeImport — wrapper preventivo para dynamic imports do Next.js / React.lazy.
 *
 * **Lição do rollback Wave 4.1 (devportal-react 2026-06-16):**
 * `routes.tsx` declarava `const Page = lazy(() => import('...'))` SEM `.catch()`.
 * Quando um chunk falhava (cache stale, network, race), React.lazy CACHEAVA a
 * Promise rejeitada e o ErrorBoundary tentava reload → loop infinito por 30 min
 * em HML. Rollback emergencial para Wave 0 single-bundle.
 *
 * **Regra a partir daqui:** todo `next/dynamic` ou React.lazy passa por este
 * wrapper. O `.catch()` é mandatório. O retorno expõe um componente fallback
 * para o caller renderizar quando o chunk falha (substitui o Suspense
 * fallback genérico, que só cobre o loading, não o error).
 *
 * @example Uso com React.lazy em Phase 3 (port das 38 rotas)
 * ```tsx
 * import { lazy } from 'react'
 * import { safeImport } from '@/lib/safeImport'
 *
 * const ProductsPage = lazy(async () => {
 *   const result = await safeImport(() => import('./pages/ProductsPage'))
 *   if (!result.ok) {
 *     // Re-throw → cai no ErrorBoundary mais próximo (src/app/error.tsx),
 *     // que oferece `unstable_retry` MANUAL. NUNCA reload automático.
 *     throw result.error
 *   }
 *   return result.module
 * })
 * ```
 *
 * @example Uso direto (sem React.lazy)
 * ```ts
 * const result = await safeImport(() => import('./heavyLib'))
 * if (!result.ok) return renderFallbackUI(result.error)
 * result.module.doStuff()
 * ```
 */

type ImportFn<T> = () => Promise<T>

export type SafeImportResult<T> =
  | { ok: true; module: T }
  | { ok: false; error: Error }

/**
 * Executa o dynamic import com `.catch()` obrigatório. Retorna um discriminated
 * union para o caller renderizar fallback custom (botão MANUAL de retry — não
 * `window.location.reload()` automático, que cria loop).
 */
export async function safeImport<T>(load: ImportFn<T>): Promise<SafeImportResult<T>> {
  try {
    const mod = await load()
    return { ok: true, module: mod }
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err))
    console.error('[safeImport]', error.message)
    return { ok: false, error }
  }
}
