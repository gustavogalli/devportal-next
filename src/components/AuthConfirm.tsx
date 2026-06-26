'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { routePaths } from '@/lib/routePaths'
import { postJson } from '@/lib/portalMutation'

const MIN_PASSWORD = 8

// Verificação de e-mail: ao montar, consome o token via POST /api/auth/verify-email
// e mostra o resultado. Sem token → estado inválido sem chamar o backend.
export function VerifyEmailClient({ token }: { token: string }) {
  const [status, setStatus] = useState<'pending' | 'ok' | 'error'>(token ? 'pending' : 'error')
  const [message, setMessage] = useState(token ? 'Verificando seu e-mail…' : 'Link de verificação inválido.')

  useEffect(() => {
    if (!token) return
    let active = true
    postJson<{ message?: string }>('/api/auth/verify-email', { token })
      .then(({ ok, data }) => {
        if (!active) return
        if (ok) {
          setStatus('ok')
          setMessage('E-mail verificado com sucesso. Você já pode entrar.')
        } else {
          setStatus('error')
          setMessage(data?.message ?? 'Não foi possível verificar o e-mail.')
        }
      })
      .catch(() => {
        if (active) {
          setStatus('error')
          setMessage('Erro de rede ao verificar o e-mail.')
        }
      })
    return () => {
      active = false
    }
  }, [token])

  return (
    <div className={`status-panel ${status === 'error' ? 'danger' : ''}`} role="status">
      <strong>Verificação de e-mail</strong>
      <p>{message}</p>
      {status === 'ok' ? (
        <Link className="button primary" href={routePaths.signIn}>
          Entrar
        </Link>
      ) : null}
    </div>
  )
}

// Redefinição de senha: form (nova senha + confirmação) que POSTa o token +
// senha para /api/auth/reset-password.
export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(
    token ? null : { text: 'Link de redefinição inválido.', ok: false },
  )

  const tooShort = password.length > 0 && password.length < MIN_PASSWORD
  const mismatch = confirm.length > 0 && password !== confirm
  const canSubmit = Boolean(token) && password.length >= MIN_PASSWORD && password === confirm && !loading

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!canSubmit) return
    setLoading(true)
    setResult(null)
    try {
      const { ok, data } = await postJson<{ message?: string }>('/api/auth/reset-password', { token, password })
      setLoading(false)
      setResult(
        ok
          ? { text: 'Senha redefinida com sucesso. Você já pode entrar.', ok: true }
          : { text: data?.message ?? 'Não foi possível redefinir a senha.', ok: false },
      )
    } catch {
      setLoading(false)
      setResult({ text: 'Erro de rede.', ok: false })
    }
  }

  if (result?.ok) {
    return (
      <div className="status-panel" role="status">
        <strong>Pronto!</strong>
        <p>{result.text}</p>
        <Link className="button primary" href={routePaths.signIn}>
          Entrar
        </Link>
      </div>
    )
  }

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <label className="field">
        <span>Nova senha</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="field">
        <span>Confirmar senha</span>
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      {tooShort ? <p className="form-hint">A senha precisa ter pelo menos {MIN_PASSWORD} caracteres.</p> : null}
      {mismatch ? <p className="form-hint">As senhas não conferem.</p> : null}
      {result && !result.ok ? (
        <p className="form-error" role="alert">
          {result.text}
        </p>
      ) : null}
      <div className="button-row">
        <button className="button primary" type="submit" disabled={!canSubmit}>
          {loading ? 'Redefinindo…' : 'Redefinir senha'}
        </button>
      </div>
    </form>
  )
}
