'use client'

import SegmentError from '@/components/SegmentError'

type Props = { error: Error & { digest?: string }; unstable_retry: () => void }

export default function CatalogItemError(props: Props) {
  return (
    <SegmentError
      {...props}
      title="Erro ao carregar a API"
      description="Não foi possível carregar os detalhes desta API. Tente novamente ou volte ao catálogo."
      backHref="/apis"
      backLabel="Voltar ao catálogo"
      logTag="[catalog-item/error]"
    />
  )
}
