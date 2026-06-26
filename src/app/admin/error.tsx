'use client'

import SegmentError from '@/components/SegmentError'

type Props = { error: Error & { digest?: string }; unstable_retry: () => void }

export default function AdminError(props: Props) {
  return (
    <SegmentError
      {...props}
      title="Erro na administração"
      description="Não foi possível carregar esta página de administração. Tente novamente ou volte ao painel admin."
      backHref="/admin"
      backLabel="Voltar ao painel admin"
      logTag="[admin/error]"
    />
  )
}
