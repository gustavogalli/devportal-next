import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// A página /forgot-password é Client Component; este layout de segmento fornece o
// título da aba (a página client não pode exportar metadata). (Auditoria Next 16 #46.)
export const metadata: Metadata = {
  title: 'Recuperar senha',
  description: 'Solicite a redefinição de senha do Portal do Desenvolvedor DASA. A resposta é sempre genérica por segurança.',
}

export default function ForgotPasswordLayout({ children }: { children: ReactNode }) {
  return children
}
