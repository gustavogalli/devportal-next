import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// A página /signup é Client Component; este layout de segmento fornece o título
// da aba (a página client não pode exportar metadata). (Auditoria Next 16 #45.)
export const metadata: Metadata = {
  title: 'Criar conta',
  description: 'Cadastre-se no Portal do Desenvolvedor DASA. A conta é criada como pendente e liberada por domínio e grupo.',
}

export default function SignUpLayout({ children }: { children: ReactNode }) {
  return children
}
