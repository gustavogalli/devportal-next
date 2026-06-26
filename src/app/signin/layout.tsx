import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// A página /signin é Client Component ('use client') e não pode exportar
// metadata. Este layout de segmento (Server Component passthrough) fornece o
// título da aba sem alterar o render. (Auditoria Next 16 #44.)
export const metadata: Metadata = {
  title: 'Entrar',
  description: 'Acesse o Portal do Desenvolvedor DASA com seu e-mail e senha corporativos.',
}

export default function SignInLayout({ children }: { children: ReactNode }) {
  return children
}
