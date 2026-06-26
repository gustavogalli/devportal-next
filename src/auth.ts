import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { type AuthenticatedUser } from '@/lib/userService'
import { usersStore } from '@/lib/usersStore'
import { credentialsAuthorize } from '@/lib/auth/credentialsAuthorize'

// Phase 5 Wave 11.1 — NextAuth v5 config.
// Q-FE-AUTH-01 V3 (2026-06-16) + diretriz 2026-06-16:
// - HML é dado real (sem mock). Credentials provider valida email+password
//   contra Drupal users_field_data sempre via usersStore (Drizzle MySQL
//   Cloud SQL HML). Sem fallback in-memory. Sem MIGRATION_USE_MOCK.
// - Session strategy = JWT (stateless, sem dependência DB para sessão).

// Augment NextAuth Session type — Session.user é AuthenticatedUser do DASA.
declare module 'next-auth' {
  interface Session {
    user: AuthenticatedUser & { name?: string | null; image?: string | null }
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  // JWT session = stateless. AUTH_SECRET rotation suportada.
  session: { strategy: 'jwt' },

  // CSRF token built-in via NextAuth (substitui Origin===Host do proxy.ts
  // para mutations sensíveis).
  //
  // Big review CRITICAL-03 (2026-06-16): trustHost=true ASSUME que Nginx
  // (deploy/nginx/devportal-next.conf) é reverse proxy LOCALHOST-only
  // (127.0.0.1:443 → 127.0.0.1:3000) atrás de Cloud Load Balancer GCP.
  // Se Node ficar exposto à internet DIRETAMENTE, X-Forwarded-* podem ser
  // spoofados → CSRF/redirect bypass. Validar via:
  //   sudo netstat -tlnp | grep "127.0.0.1:3000"
  // Documentado em deploy/README.md.
  trustHost: true,

  providers: [
    Credentials({
      name: 'Credenciais DASA',
      credentials: {
        // `identifier` aceita email OU nome de usuário; `email` é mantido como
        // alias para compatibilidade com o formulário de login existente.
        identifier: { label: 'Email ou usuário', type: 'text' },
        email: { label: 'Email', type: 'email' },
        password: { label: 'Senha', type: 'password' },
      },
      // O 2º parâmetro `request` (NextAuth v5) dá acesso ao IP de origem — usado
      // pela orquestração para aplicar flood/rate-limit de login (por IP e por
      // conta) antes de gastar o hash, com limpeza no sucesso. Toda a decisão
      // vive em `credentialsAuthorize` (testável); aqui só convertemos para o
      // shape de `User` do NextAuth.
      async authorize(rawCredentials, request) {
        const user = await credentialsAuthorize(rawCredentials, request, {
          store: usersStore,
        })
        if (!user) return null
        // Retorna shape JWT-friendly. NextAuth empacota em session.user.
        // NextAuth User shape — id + email + name padrão. Campos custom
        // (roles, status, etc.) propagam via jwt callback abaixo.
        return {
          id: user.id,
          email: user.email,
          name: user.firstName ?? user.email,
          // Anexa AuthenticatedUser inteiro como custom field acessado no callback.
          _dasaUser: user,
        } as never // NextAuth `User` type não tem _dasaUser; usa never pra silenciar
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      // Primeira chamada (right after authorize): user contém shape custom com _dasaUser.
      if (user) {
        const dasaUser = (user as unknown as { _dasaUser?: AuthenticatedUser })._dasaUser
        if (dasaUser) {
          token.id = dasaUser.id
          token.email = dasaUser.email
          token.roles = dasaUser.roles
          token.status = dasaUser.status
          token.firstName = dasaUser.firstName
          token.lastName = dasaUser.lastName
          token.dasaEmailVerified = dasaUser.emailVerified
        }
      }
      return token
    },
    async session({ session, token }) {
      // Big review HIGH-02 fix (2026-06-16): runtime validation antes do cast.
      // Token corrupto/spoofed → throw em vez de propagar shape inválido.
      if (token && session.user) {
        if (typeof token.id !== 'string' || typeof token.email !== 'string') {
          console.error('[auth] Invalid token shape — id/email missing or wrong type', {
            hasId: typeof token.id,
            hasEmail: typeof token.email,
          })
          throw new Error('Sessão inválida.')
        }
        const status: AuthenticatedUser['status'] =
          token.status === 'active' || token.status === 'blocked' || token.status === 'pending'
            ? token.status
            : 'pending'
        const dasaUser: AuthenticatedUser = {
          id: token.id,
          email: token.email,
          firstName: typeof token.firstName === 'string' ? token.firstName : null,
          lastName: typeof token.lastName === 'string' ? token.lastName : null,
          roles: Array.isArray(token.roles) ? (token.roles as string[]) : ['authenticated'],
          status,
          emailVerified: Boolean(token.dasaEmailVerified),
        }
        session.user = dasaUser as unknown as typeof session.user
      }
      return session
    },
  },

  pages: {
    signIn: '/signin',
    error: '/signin', // erros de auth voltam para signin com query param ?error=
  },
})
