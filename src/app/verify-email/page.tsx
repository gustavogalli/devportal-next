import type { Metadata } from 'next'
import { VerifyEmailClient } from '@/components/AuthConfirm'

// Página de verificação de e-mail (/verify-email?token=...). Server Component que
// lê o token e delega ao client component (que consome o token no backend).

export const metadata: Metadata = { title: 'Verificar e-mail' }

export const dynamic = 'force-dynamic'

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <section className="page-stack auth-narrow">
      <div className="page-heading">
        <span className="eyebrow">Conta</span>
        <h1>Verificação de e-mail</h1>
      </div>
      <VerifyEmailClient token={token ?? ''} />
    </section>
  )
}
