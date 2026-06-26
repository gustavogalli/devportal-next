'use client'

import SegmentError from '@/components/SegmentError'

type Props = { error: Error & { digest?: string }; unstable_retry: () => void }

export default function AppsError(props: Props) {
  return (
    <SegmentError
      {...props}
      title="Erro ao carregar as aplicações"
      description="Não foi possível carregar suas aplicações. Tente novamente ou volte ao painel."
      backHref="/dashboard"
      backLabel="Voltar ao painel"
      logTag="[apps/error]"
    />
  )
}
