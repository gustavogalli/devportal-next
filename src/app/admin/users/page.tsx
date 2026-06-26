import { bffJson } from '@/lib/bffClient'
import type { AdminUserRow, AdminUsersResponse } from '@/lib/adminService'
import { RequireAccess } from '@/components/RequireAccess'
import { AdminUserActions } from '@/components/AdminUserActions'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Pessoas' }

// Admin — Pessoas (/admin/users). Inventário read-only dos desenvolvedores
// cadastrados (uid, papéis, status, verificação de e-mail). default =
// <RequireAccess adminOnly>; UsersContent (named) é testado direto.
// bffJson admin-gated: sem allowUnauthenticated → throw em 401/403 →
// estado de erro (defesa em camadas com o RequireAccess).

export const dynamic = 'force-dynamic'

const STATUS_LABEL: Record<AdminUserRow['status'], string> = {
  active: 'ativo',
  pending: 'pendente',
  blocked: 'bloqueado',
}

function UsersHeading() {
  return (
    <div className="page-heading">
      <span className="eyebrow">Administração</span>
      <h1>Pessoas</h1>
      <p>
        Inventário dos desenvolvedores cadastrados, com papéis, status e
        verificação de e-mail. Use a coluna de ações para aprovar cadastros
        pendentes, bloquear e desbloquear contas.
      </p>
    </div>
  )
}

function formatDate(iso: string): string {
  // ISO → data curta (YYYY-MM-DD); valor inesperado é renderizado como veio.
  return iso.length >= 10 ? iso.slice(0, 10) : iso
}

export async function UsersContent() {
  let data: AdminUsersResponse
  try {
    data = await bffJson<AdminUsersResponse>('/api/portal/admin/users')
  } catch {
    return (
      <section className="page-stack">
        <UsersHeading />
        <div className="status-panel danger" role="status">
          <strong>Inventário de pessoas indisponível</strong>
          <p>
            Não foi possível carregar os desenvolvedores agora. Verifique seu
            acesso de administrador e tente novamente.
          </p>
        </div>
      </section>
    )
  }

  const { users, note } = data

  return (
    <section className="page-stack">
      <UsersHeading />

      {users.length === 0 ? (
        <div className="status-panel warning" role="status">
          <strong>Nenhum desenvolvedor cadastrado</strong>
          <p>{note}</p>
        </div>
      ) : (
        <>
          <p className="form-success" role="note">
            {note}
          </p>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">uid</th>
                <th scope="col">Nome</th>
                <th scope="col">E-mail</th>
                <th scope="col">Papéis</th>
                <th scope="col">Status</th>
                <th scope="col">E-mail verificado</th>
                <th scope="col">Cadastro</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>{user.uid ?? '—'}</td>
                  <td>{user.displayName}</td>
                  <td>{user.email}</td>
                  <td>{user.roles.length > 0 ? user.roles.join(', ') : '—'}</td>
                  <td>
                    <span className="tag" aria-label={`status-${user.id}`}>
                      {STATUS_LABEL[user.status]}
                    </span>
                  </td>
                  <td>{user.emailVerified ? 'sim' : 'não'}</td>
                  <td>{formatDate(user.createdAt)}</td>
                  <td>
                    <AdminUserActions userId={user.id} status={user.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}

export default function AdminUsersPage() {
  return (
    <RequireAccess adminOnly>
      <UsersContent />
    </RequireAccess>
  )
}
