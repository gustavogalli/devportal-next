'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { routePaths } from '@/lib/routePaths'

// Phase 3 Wave 12 batch 2 (re)entregue 2026-06-19 — Sign Up (UI only).
// Port visual de devportal-react SignUpPage. Cadastro de parceiro: o
// comportamento legado (conta pendente + aprovação por domínio do e-mail +
// fallback Grupo Portal) é preservado e plugado no Node BFF (`/api/auth/register`)
// em wave posterior. Client component p/ inputs controlados; form noValidate.

type SignUpForm = {
  firstName: string
  lastName: string
  email: string
  password: string
  confirmPassword: string
}

const EMPTY_FORM: SignUpForm = {
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  confirmPassword: '',
}

export default function SignUpPage() {
  const [form, setForm] = useState<SignUpForm>(EMPTY_FORM)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  function updateField(field: keyof SignUpForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      })
      setLoading(false)
      if (res.ok) {
        setDone(true)
        return
      }
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      setError(data.message ?? 'Não foi possível concluir o cadastro.')
    } catch {
      setLoading(false)
      setError('Não foi possível concluir o cadastro.')
    }
  }

  if (done) {
    return (
      <section className="auth-card narrow">
        <span className="eyebrow">Criar conta</span>
        <h1>Cadastro recebido</h1>
        <p role="status">
          Sua conta foi criada e está pendente de aprovação. Se a verificação de
          e-mail estiver ativa, confira sua caixa de entrada para confirmar o
          endereço.
        </p>
        <div className="auth-links">
          <Link className="inline-link" href={routePaths.signIn}>
            Ir para o login
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section className="auth-card narrow">
      <span className="eyebrow">Criar conta</span>
      <h1>Cadastro de parceiro</h1>
      <p>
        A conta é criada como pendente; a liberação das APIs é aplicada pelo
        domínio do e-mail e pelo grupo aprovado.
      </p>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <form
        className="form-stack"
        aria-label="Criar conta"
        noValidate
        onSubmit={handleSubmit}
      >
        <label>
          Nome
          <input
            name="firstName"
            value={form.firstName}
            onChange={(event) => updateField('firstName', event.target.value)}
            autoComplete="given-name"
          />
        </label>
        <label>
          Sobrenome
          <input
            name="lastName"
            value={form.lastName}
            onChange={(event) => updateField('lastName', event.target.value)}
            autoComplete="family-name"
          />
        </label>
        <label>
          E-mail
          <input
            name="email"
            type="email"
            value={form.email}
            onChange={(event) => updateField('email', event.target.value)}
            autoComplete="email"
          />
        </label>
        <label>
          Senha
          <input
            name="password"
            type="password"
            value={form.password}
            onChange={(event) => updateField('password', event.target.value)}
            autoComplete="new-password"
          />
        </label>
        <label>
          Confirmar senha
          <input
            name="confirmPassword"
            type="password"
            value={form.confirmPassword}
            onChange={(event) =>
              updateField('confirmPassword', event.target.value)
            }
            autoComplete="new-password"
          />
        </label>

        <button className="button primary" type="submit" disabled={loading}>
          {loading ? 'Enviando…' : 'Criar conta'}
        </button>
      </form>

      <div className="auth-links">
        <Link className="inline-link" href={routePaths.signIn}>
          Já tenho conta
        </Link>
      </div>
    </section>
  )
}
