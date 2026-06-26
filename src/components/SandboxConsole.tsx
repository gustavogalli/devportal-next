'use client'

import { useState } from 'react'
import { postJson } from '@/lib/portalMutation'

// Console interativo do Sandbox / try-it (Front-1). A tela de detalhe (/[slug])
// passa o id do catálogo; ao abrir, carrega as operações da spec
// (GET /api/portal/catalog/{id}) e deixa o desenvolvedor montar e enviar uma
// requisição contra os servidores da spec via POST .../sandbox. O backend
// (runSandbox) já resolve destino, faz a guarda SSRF e devolve status/headers/body.

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
type Method = (typeof METHODS)[number]

type OperationOption = { method: Method; path: string; summary: string }

type SandboxResponseView = {
  status: number
  reasonPhrase?: string
  statusText?: string
  headers?: Record<string, string>
  body?: string
  destination?: { url?: string | null }
  message?: string
}

type Row = { key: string; value: string }

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function coerceMethod(value: unknown): Method {
  const upper = asString(value, 'GET').toUpperCase()
  return (METHODS as readonly string[]).includes(upper) ? (upper as Method) : 'GET'
}

/** Nomes dos placeholders `{param}` no template do path. */
function pathParamNames(path: string): string[] {
  const names: string[] = []
  const re = /\{([^}]+)\}/g
  let match: RegExpExecArray | null
  while ((match = re.exec(path)) !== null) {
    const name = match[1]
    if (name) names.push(name)
  }
  return names
}

function rowsToRecord(rows: Row[]): Record<string, string> {
  const record: Record<string, string> = {}
  for (const { key, value } of rows) {
    const trimmed = key.trim()
    if (trimmed) record[trimmed] = value
  }
  return record
}

function methodAllowsBody(method: Method): boolean {
  return method !== 'GET' && method !== 'HEAD'
}

export function SandboxConsole({ catalogId }: { catalogId: string }) {
  const [open, setOpen] = useState(false)
  const [loadingSpec, setLoadingSpec] = useState(false)
  const [specError, setSpecError] = useState<string | null>(null)
  const [operations, setOperations] = useState<OperationOption[]>([])

  const [method, setMethod] = useState<Method>('GET')
  const [path, setPath] = useState('/')
  const [pathParamRows, setPathParamRows] = useState<Row[]>([])
  const [queryRows, setQueryRows] = useState<Row[]>([])
  const [headerRows, setHeaderRows] = useState<Row[]>([])
  const [body, setBody] = useState('')

  const [sending, setSending] = useState(false)
  const [response, setResponse] = useState<SandboxResponseView | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)

  function catalogUrl(suffix = ''): string {
    return `/api/portal/catalog/${encodeURIComponent(catalogId)}${suffix}`
  }

  async function openConsole(): Promise<void> {
    setOpen(true)
    if (operations.length > 0 || loadingSpec) return
    setLoadingSpec(true)
    setSpecError(null)
    try {
      const res = await fetch(catalogUrl(), {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) {
        setSpecError('Não foi possível carregar as operações desta API.')
        setLoadingSpec(false)
        return
      }
      const data = (await res.json().catch(() => ({}))) as { operations?: unknown }
      const list = Array.isArray(data.operations) ? data.operations : []
      const ops: OperationOption[] = list.map((raw) => {
        const op = (raw ?? {}) as Record<string, unknown>
        return {
          method: coerceMethod(op.method),
          path: asString(op.path, '/'),
          summary: asString(op.summary),
        }
      })
      setOperations(ops)
      setLoadingSpec(false)
    } catch {
      setSpecError('Erro de rede ao carregar as operações.')
      setLoadingSpec(false)
    }
  }

  function selectOperation(index: number): void {
    const op = operations[index]
    if (!op) return
    setMethod(op.method)
    setPath(op.path)
    setPathParamRows(pathParamNames(op.path).map((name) => ({ key: name, value: '' })))
    setResponse(null)
    setSendError(null)
  }

  function updateRow(
    rows: Row[],
    setter: (rows: Row[]) => void,
    index: number,
    field: 'key' | 'value',
    next: string,
  ): void {
    setter(rows.map((row, i) => (i === index ? { ...row, [field]: next } : row)))
  }

  async function send(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setSending(true)
    setSendError(null)
    setResponse(null)
    try {
      const { ok, data } = await postJson<SandboxResponseView>(catalogUrl('/sandbox'), {
        method,
        path,
        pathParams: rowsToRecord(pathParamRows),
        query: rowsToRecord(queryRows),
        headers: rowsToRecord(headerRows),
        body: methodAllowsBody(method) ? body : '',
      })
      setSending(false)
      if (!ok) {
        setSendError(data?.message ?? 'Falha ao executar a requisição.')
        return
      }
      setResponse(data)
    } catch {
      setSending(false)
      setSendError('Erro de rede ao executar a requisição.')
    }
  }

  if (!open) {
    return (
      <button className="button primary" type="button" onClick={openConsole}>
        Abrir sandbox
      </button>
    )
  }

  return (
    <section className="sandbox-console" aria-label="Sandbox / try-it">
      <h2>Sandbox</h2>

      {loadingSpec ? <p role="status">Carregando operações…</p> : null}
      {specError ? (
        <p className="form-error" role="status">
          {specError}
        </p>
      ) : null}

      {operations.length > 0 ? (
        <div className="field">
          <label htmlFor="sandbox-operation">Operação</label>
          <select
            id="sandbox-operation"
            defaultValue=""
            onChange={(e) => selectOperation(Number(e.target.value))}
          >
            <option value="" disabled>
              Selecione uma operação…
            </option>
            {operations.map((op, index) => (
              <option key={`${op.method} ${op.path} ${index}`} value={index}>
                {op.method} {op.path}
                {op.summary ? ` — ${op.summary}` : ''}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <form className="sandbox-form" onSubmit={send} noValidate>
        <div className="sandbox-request-line">
          <div className="field">
            <label htmlFor="sandbox-method">Método</label>
            <select
              id="sandbox-method"
              value={method}
              onChange={(e) => setMethod(coerceMethod(e.target.value))}
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="field sandbox-path">
            <label htmlFor="sandbox-path">Path</label>
            <input
              id="sandbox-path"
              type="text"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              disabled={sending}
            />
          </div>
        </div>

        {pathParamRows.length > 0 ? (
          <fieldset className="sandbox-group">
            <legend>Parâmetros de path</legend>
            {pathParamRows.map((row, index) => (
              <div className="sandbox-kv" key={`path-${row.key}-${index}`}>
                <label htmlFor={`sandbox-path-${index}`}>{row.key}</label>
                <input
                  id={`sandbox-path-${index}`}
                  type="text"
                  value={row.value}
                  onChange={(e) =>
                    updateRow(pathParamRows, setPathParamRows, index, 'value', e.target.value)
                  }
                  disabled={sending}
                />
              </div>
            ))}
          </fieldset>
        ) : null}

        <KeyValueEditor
          legend="Query string"
          rows={queryRows}
          disabled={sending}
          onAdd={() => setQueryRows([...queryRows, { key: '', value: '' }])}
          onChange={(index, field, next) =>
            updateRow(queryRows, setQueryRows, index, field, next)
          }
          onRemove={(index) => setQueryRows(queryRows.filter((_, i) => i !== index))}
          namePrefix="query"
        />

        <KeyValueEditor
          legend="Headers"
          rows={headerRows}
          disabled={sending}
          onAdd={() => setHeaderRows([...headerRows, { key: '', value: '' }])}
          onChange={(index, field, next) =>
            updateRow(headerRows, setHeaderRows, index, field, next)
          }
          onRemove={(index) => setHeaderRows(headerRows.filter((_, i) => i !== index))}
          namePrefix="header"
        />

        {methodAllowsBody(method) ? (
          <div className="field">
            <label htmlFor="sandbox-body">Corpo (body)</label>
            <textarea
              id="sandbox-body"
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={sending}
            />
          </div>
        ) : null}

        <div className="button-row">
          <button className="button primary" type="submit" disabled={sending}>
            {sending ? 'Enviando…' : 'Enviar requisição'}
          </button>
          <button
            className="button ghost"
            type="button"
            disabled={sending}
            onClick={() => setOpen(false)}
          >
            Fechar
          </button>
        </div>
      </form>

      {sendError ? (
        <p className="form-error" role="status">
          {sendError}
        </p>
      ) : null}

      {response ? (
        <div className="sandbox-response" aria-label="Resposta do sandbox">
          <p className="sandbox-status">
            <strong>
              {response.status} {response.reasonPhrase ?? response.statusText ?? ''}
            </strong>
            {response.destination?.url ? (
              <span className="sandbox-destination"> · {response.destination.url}</span>
            ) : null}
          </p>
          {response.headers && Object.keys(response.headers).length > 0 ? (
            <details>
              <summary>Headers da resposta</summary>
              <dl className="sandbox-response-headers">
                {Object.entries(response.headers).map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
          <pre className="sandbox-response-body">{response.body ?? ''}</pre>
        </div>
      ) : null}
    </section>
  )
}

function KeyValueEditor({
  legend,
  rows,
  disabled,
  onAdd,
  onChange,
  onRemove,
  namePrefix,
}: {
  legend: string
  rows: Row[]
  disabled: boolean
  onAdd: () => void
  onChange: (index: number, field: 'key' | 'value', next: string) => void
  onRemove: (index: number) => void
  namePrefix: string
}) {
  return (
    <fieldset className="sandbox-group">
      <legend>{legend}</legend>
      {rows.map((row, index) => (
        <div className="sandbox-kv" key={`${namePrefix}-${index}`}>
          <input
            aria-label={`${legend} chave ${index + 1}`}
            type="text"
            placeholder="nome"
            value={row.key}
            onChange={(e) => onChange(index, 'key', e.target.value)}
            disabled={disabled}
          />
          <input
            aria-label={`${legend} valor ${index + 1}`}
            type="text"
            placeholder="valor"
            value={row.value}
            onChange={(e) => onChange(index, 'value', e.target.value)}
            disabled={disabled}
          />
          <button
            className="button ghost"
            type="button"
            onClick={() => onRemove(index)}
            disabled={disabled}
            aria-label={`Remover ${legend} ${index + 1}`}
          >
            ✕
          </button>
        </div>
      ))}
      <button className="button ghost" type="button" onClick={onAdd} disabled={disabled}>
        + Adicionar {legend.toLowerCase()}
      </button>
    </fieldset>
  )
}
