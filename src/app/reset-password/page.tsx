import type { Metadata } from 'next'
import { ResetPasswordForm } from '@/components/AuthConfirm'

// Página de redefinição de senha (/reset-password?token=...). Server Component que
// lê o token e delega ao form (que envia token + nova senha ao backend).

export const metadata: Metadata = { title: 'Redefinir senha' }

export const dynamic = 'force-dynamic'

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  return (
    <section className="page-stack auth-narrow">
      <div className="page-heading">
        <span className="eyebrow">Conta</span>
        <h1>Redefinir senha</h1>
        <p>Escolha uma nova senha para a sua conta.</p>
      </div>
      <ResetPasswordForm token={token ?? ''} />
    </section>
  )
}
