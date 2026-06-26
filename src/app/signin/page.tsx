'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { routePaths } from '@/lib/routePaths'
import DasaLogoMark from '@/components/DasaLogoMark'

// Login — Autenticação (handoff Figma 2026-06-20).
// Split hero (navy) + painel de acesso (branco), inputs underline, eye toggle.
// Comportamentos do handoff:
//  - Botão "Acessar" habilitado apenas com e-mail válido + senha preenchida.
//  - Submit → loading (spinner + campos desabilitados, previne duplo envio).
//  - Erro → banner inline, campos voltam editáveis, botão volta ao default.
//  - Sucesso → /dashboard. Eye icon alterna password/text.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function SignInPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Validação automática do e-mail + ambos os campos preenchidos (handoff).
  const canSubmit = EMAIL_RE.test(email.trim()) && password.length > 0 && !loading

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit) return
    setError(null)
    setLoading(true)
    try {
      const result = await signIn('credentials', {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      })
      if (!result || result.error) {
        setError('Credenciais inválidas. Verifique seu e-mail e senha.')
      } else {
        // Pós-login: navega para o painel E invalida o Router Cache do App
        // Router. Sem o refresh, um prefetch anterior (deslogado) do shell
        // podia ser servido do cache → o servidor renderizava sem a sessão
        // recém-criada e o usuário precisava "logar 2x". O refresh re-busca os
        // Server Components autenticados já com o cookie de sessão novo.
        router.push(routePaths.dashboard)
        router.refresh()
      }
    } catch {
      setError('Erro de conexão. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="auth-split">
      <div className="auth-hero">
        <h1>Acesse seus produtos de saúde</h1>
        <p>
          Entre no portal para explorar o catálogo completo, gerenciar
          credenciais OAuth e testar endpoints no sandbox seguro.
        </p>
      </div>

      <div className="auth-panel">
        <div className="auth-panel-inner">
          <span className="auth-panel-logo">
            <DasaLogoMark />
            Dasa for Developers
          </span>

          <div className="auth-panel-head">
            <h2>Acessar conta</h2>
            <p>
              Entre no portal para explorar nosso catálogo completo, gerenciar
              credenciais e integrar com segurança e velocidade.
            </p>
          </div>

          <form
            className="auth-form"
            aria-label="Acessar conta"
            noValidate
            onSubmit={handleSubmit}
          >
            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}

            <div className="field-underline">
              <label htmlFor="login-email">E-mail corporativo</label>
              <div className="field-control">
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="username"
                  disabled={loading}
                />
              </div>
            </div>

            <div className="field-underline">
              <label htmlFor="login-password">Senha</label>
              <div className="field-control">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  disabled={loading}
                />
                <button
                  type="button"
                  className="field-eye"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={showPassword}
                  disabled={loading}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <Link className="auth-forgot" href={routePaths.forgotPassword}>
              Esqueci senha
            </Link>

            <button className="auth-submit" type="submit" disabled={!canSubmit}>
              {loading ? (
                <>
                  <span className="auth-spinner" aria-hidden="true" />
                  Acessando…
                </>
              ) : (
                'Acessar'
              )}
            </button>
          </form>

          <p className="auth-secondary">
            Ainda não tem conta?{' '}
            <Link href={routePaths.signUp}>Criar conta</Link>
          </p>

          <p className="auth-legal">
            Ao entrar, você concorda com os{' '}
            <a href="/termos-de-uso" target="_blank" rel="noopener noreferrer">
              Termos de Uso
            </a>{' '}
            e{' '}
            <a
              href="/politica-de-privacidade"
              target="_blank"
              rel="noopener noreferrer"
            >
              Política de Privacidade
            </a>
          </p>
        </div>
      </div>
    </section>
  )
}

function EyeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5.2A9.5 9.5 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.8M6.1 6.1A17 17 0 0 0 2 12s3.5 7 10 7a9.5 9.5 0 0 0 3-.5"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  )
}
