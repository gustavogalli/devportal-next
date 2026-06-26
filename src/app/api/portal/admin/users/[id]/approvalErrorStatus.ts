import type { AdminApprovalError } from '@/lib/auth/adminApprovalService'

// Mapeia o código de erro do fluxo de aprovação → status HTTP, compartilhado
// pelas rotas approve/block/unblock.
//   NOT_FOUND          → 404 (usuário inexistente)
//   INVALID_STATE      → 409 (transição inválida / corrida perdida)
//   EMAIL_NOT_VERIFIED → 422 (precondição: e-mail não verificado)
export function approvalErrorStatus(code: AdminApprovalError['code']): number {
  switch (code) {
    case 'NOT_FOUND':
      return 404
    case 'EMAIL_NOT_VERIFIED':
      return 422
    case 'INVALID_STATE':
    default:
      return 409
  }
}
