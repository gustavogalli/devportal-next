'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { routePaths } from '@/lib/routePaths'

// Phase 3 Wave 12 batch 2 (re)entregue 2026-06-19 — Forgot Password (UI only).
// Port visual de devportal-react ForgotPasswordPage. Mensagem enumeration-safe:
// nunca revela se a conta existe. A ação real (POST /api/auth/password-reset
// com defesa de enumeração + e-mail) é plugada em wave posterior. noValidate.

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/auth/password-reset', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ identifier }),
      })
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      // Resposta sempre genérica (anti-enumeração) — exibe a mensagem do backend.
      setMessage(
        data.message ??
          'Se o identificador corresponder a uma conta, enviaremos instruções.',
      )
    } catch {
      setMessage(
        'Se o identificador corresponder a uma conta, enviaremos instruções.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="auth-card narrow">
      <span className="eyebrow">Recuperação</span>
      <h1>Recuperar senha</h1>
      <p>
        Quando possível, o portal envia instruções de redefinição sem revelar
        se a conta existe.
      </p>

      {message ? (
        <p className="form-status" role="status">
          {message}
        </p>
      ) : null}

      <form
        className="form-stack"
        aria-label="Recuperar senha"
        noValidate
        onSubmit={handleSubmit}
      >
        <label>
          Identificador ou e-mail
          <input
            name="identifier"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
          />
        </label>

        <button className="button primary" type="submit" disabled={loading}>
          {loading ? 'Enviando…' : 'Enviar instruções'}
        </button>
      </form>

      <div className="auth-links">
        <Link className="inline-link" href={routePaths.signIn}>
          Voltar para o login
        </Link>
      </div>
    </section>
  )
}
