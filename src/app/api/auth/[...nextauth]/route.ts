// Phase 5 Wave 11.1 — NextAuth v5 catch-all handler.
// Exporta GET + POST do NextAuth para cobrir todos os endpoints do protocolo:
//   /api/auth/signin      — inicia flow
//   /api/auth/callback/*  — recebe resposta do provider
//   /api/auth/signout     — encerra sessão
//   /api/auth/session     — retorna sessão atual (JSON)
//   /api/auth/csrf        — gera CSRF token (built-in NextAuth)
//
// CRITICAL-03 (Wave 13): trustHost=true assume que Nginx faz proxy localhost-only.
// Validar: `sudo netstat -tlnp | grep "127.0.0.1:3000"` antes de expor à internet.
import { handlers } from '@/auth'
export const { GET, POST } = handlers
