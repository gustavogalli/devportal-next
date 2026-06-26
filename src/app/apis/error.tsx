'use client'

import SegmentError from '@/components/SegmentError'

type Props = { error: Error & { digest?: string }; unstable_retry: () => void }

export default function ApisError(props: Props) {
  return (
    <SegmentError
      {...props}
      title="Erro ao carregar o catálogo"
      description="Não foi possível carregar o catálogo de APIs. Tente novamente ou volte ao início."
      backHref="/"
      backLabel="Voltar ao início"
      logTag="[apis/error]"
    />
  )
}
