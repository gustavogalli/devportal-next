import type {
  OperationMeta,
  ParameterMeta,
  ResponseMeta,
  SchemaNode,
  ServerMeta,
  TagMeta,
  WebhookMeta,
} from '@/lib/spec/types'

// Viewer OpenAPI completo (F2.1). Server Component puro — sem JS de cliente,
// usa <details> nativo. Renderiza a especificação navegável a partir do
// spec_meta já derivado no backend (getCatalogItemDetail):
//
//  - servidores;
//  - operações AGRUPADAS POR TAG (com navegação por âncora) quando há tags,
//    caindo numa lista plana quando nenhuma operação é taggeada;
//  - parâmetros, corpo da requisição e respostas COM o schema completo
//    (propriedades, tipos, obrigatoriedade, enum, nullable, `$ref` resolvido,
//    oneOf/anyOf/allOf e itens de array) + exemplos;
//  - galeria de modelos (schemas reutilizáveis) e webhooks.
//
// O metadado já vem normalizado e com `$ref` local resolvido; aqui só há
// renderização. Profundidade de schema limitada para evitar árvores gigantes.

const MAX_SCHEMA_DEPTH = 8

// Estrutura comum a operações e webhooks (webhook é uma operação sem os campos
// de content-type, identificada por nome) — permite reusar o mesmo renderer.
type RenderableOperation = Omit<
  OperationMeta,
  'requestContentType' | 'responseContentType'
>

function methodClass(method: string): string {
  return `http-method method-${method.toLowerCase()}`
}

/** Último segmento de um `$ref` (`#/components/schemas/Pet` → `Pet`). */
function refName(ref: string): string {
  if (!ref) return ''
  const segments = ref.split('/').filter(Boolean)
  return segments[segments.length - 1] || ref
}

/** Rótulo de tipo legível para um nó de schema. */
function schemaTypeLabel(node: SchemaNode): string {
  if (node.ref) return refName(node.ref)
  if (node.type === 'array') {
    const inner =
      (node.itemsRef && refName(node.itemsRef)) ||
      (node.items ? schemaTypeLabel(node.items) : '') ||
      node.itemsType
    return inner ? `array<${inner}>` : 'array'
  }
  const base = node.type || (node.properties.length > 0 ? 'object' : 'any')
  return node.format ? `${base} (${node.format})` : base
}

function schemaFlags(node: SchemaNode): string[] {
  const flags: string[] = []
  if (node.nullable) flags.push('nullable')
  if (node.deprecated) flags.push('deprecated')
  if (node.readOnly) flags.push('readOnly')
  if (node.writeOnly) flags.push('writeOnly')
  return flags
}

function hasExample(value: string | null): value is string {
  return value !== null && value !== ''
}

/** Um nó de schema pode ser expandido (tem estrutura aninhada navegável). */
function isExpandable(node: SchemaNode): boolean {
  if (node.properties.length > 0) return true
  if (node.oneOf.length > 0 || node.anyOf.length > 0 || node.allOf.length > 0) return true
  if (node.items) {
    return (
      node.items.properties.length > 0 ||
      node.items.ref !== '' ||
      node.items.oneOf.length > 0 ||
      node.items.anyOf.length > 0 ||
      node.items.allOf.length > 0
    )
  }
  return false
}

function ExampleBlock({ example }: { example: string | null }) {
  if (!hasExample(example)) return null
  return <pre className="spec-example">{example}</pre>
}

function SchemaPropertyTable({ parent, depth }: { parent: SchemaNode; depth: number }) {
  const required = new Set(parent.required)
  const canNest = depth + 1 < MAX_SCHEMA_DEPTH
  return (
    <>
      <table className="spec-schema-table">
        <thead>
          <tr>
            <th>Campo</th>
            <th>Tipo</th>
            <th>Obrigatório</th>
            <th>Descrição</th>
          </tr>
        </thead>
        <tbody>
          {parent.properties.map((prop, index) => (
            <tr key={`prop-${index}-${prop.name}`}>
              <td>
                <code>{prop.name}</code>
              </td>
              <td>{schemaTypeLabel(prop)}</td>
              <td>{required.has(prop.name) ? 'sim' : 'não'}</td>
              <td>
                {prop.description || '—'}
                {prop.enumValues.length > 0 ? (
                  <div className="spec-schema-enum">valores: {prop.enumValues.join(', ')}</div>
                ) : null}
                {hasExample(prop.example) ? (
                  <code className="spec-schema-example-inline">ex: {prop.example}</code>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {canNest
        ? parent.properties
            .filter((prop) => isExpandable(prop))
            .map((prop, index) => (
              <details className="spec-schema-nested" key={`nested-${index}-${prop.name}`}>
                <summary>
                  <code>{prop.name}</code>{' '}
                  <span className="spec-schema-type">{schemaTypeLabel(prop)}</span>
                </summary>
                <SchemaView schema={prop} depth={depth + 1} />
              </details>
            ))
        : null}
    </>
  )
}

function SchemaView({ schema, depth = 0 }: { schema: SchemaNode | null; depth?: number }) {
  if (!schema) return null
  const flags = schemaFlags(schema)
  const tooDeep = depth >= MAX_SCHEMA_DEPTH

  return (
    <div className="spec-schema">
      <p className="spec-schema-head">
        <span className="spec-schema-type">{schemaTypeLabel(schema)}</span>
        {flags.map((flag) => (
          <span className="spec-schema-flag" key={flag}>
            {flag}
          </span>
        ))}
      </p>
      {schema.description ? <p className="spec-schema-desc">{schema.description}</p> : null}
      {schema.enumValues.length > 0 ? (
        <p className="spec-schema-enum">valores: {schema.enumValues.join(', ')}</p>
      ) : null}
      <ExampleBlock example={schema.example} />

      {!tooDeep && schema.properties.length > 0 ? (
        <SchemaPropertyTable parent={schema} depth={depth} />
      ) : null}

      {!tooDeep && schema.items && isExpandable(schema) && schema.properties.length === 0 ? (
        <details className="spec-schema-nested">
          <summary>Itens do array</summary>
          <SchemaView schema={schema.items} depth={depth + 1} />
        </details>
      ) : null}

      {!tooDeep
        ? (['allOf', 'oneOf', 'anyOf'] as const).map((key) =>
            schema[key].length > 0 ? (
              <details className="spec-schema-nested" key={key}>
                <summary>
                  {key} ({schema[key].length})
                </summary>
                {schema[key].map((branch, index) => (
                  <SchemaView schema={branch} depth={depth + 1} key={`${key}-${index}`} />
                ))}
              </details>
            ) : null,
          )
        : null}
    </div>
  )
}

function ParameterTable({ parameters }: { parameters: ParameterMeta[] }) {
  if (parameters.length === 0) return null
  return (
    <table className="spec-param-table">
      <thead>
        <tr>
          <th>Parâmetro</th>
          <th>Em</th>
          <th>Tipo</th>
          <th>Obrigatório</th>
          <th>Descrição</th>
        </tr>
      </thead>
      <tbody>
        {parameters.map((p, index) => (
          <tr key={`${p.in}-${p.name}-${index}`}>
            <td>
              <code>{p.name}</code>
            </td>
            <td>{p.in}</td>
            <td>{p.schema ? schemaTypeLabel(p.schema) : '—'}</td>
            <td>{p.required ? 'sim' : 'não'}</td>
            <td>
              {p.description || '—'}
              {p.schema && p.schema.enumValues.length > 0 ? (
                <div className="spec-schema-enum">valores: {p.schema.enumValues.join(', ')}</div>
              ) : null}
              {hasExample(p.example) ? (
                <code className="spec-schema-example-inline">ex: {p.example}</code>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ResponseBlock({
  response,
  fallbackExample,
}: {
  response: ResponseMeta
  fallbackExample: string | null
}) {
  const example = hasExample(response.example) ? response.example : fallbackExample
  return (
    <div className="spec-response">
      <p className="spec-response-head">
        <code>{response.statusCode}</code> {response.description || '—'}
        {response.contentTypes.length > 0 ? ` (${response.contentTypes.join(', ')})` : ''}
      </p>
      <SchemaView schema={response.schema} />
      <ExampleBlock example={example} />
    </div>
  )
}

function OperationDetail({
  operation,
  name,
}: {
  operation: RenderableOperation
  name?: string
}) {
  const headPath = name || operation.path
  const title = operation.summary || operation.operationId || (name ? '' : operation.path)
  const requestExample = operation.requestBody?.example ?? operation.requestExample
  // O exemplo de resposta no nível da operação só faz sentido na 1ª resposta de
  // sucesso (2xx) que não tenha exemplo próprio — evita duplicar em 4xx/5xx.
  const primarySuccessIndex = operation.responses.findIndex((r) => r.statusCode.startsWith('2'))

  return (
    <details className="spec-operation">
      <summary>
        <span className={methodClass(operation.method)}>{operation.method}</span>
        <code className="spec-op-path">{headPath}</code>
        {title ? <span className="spec-op-title">{title}</span> : null}
        {operation.deprecated ? <span className="spec-op-deprecated">deprecated</span> : null}
      </summary>

      <div className="spec-operation-body">
        {operation.description ? <p>{operation.description}</p> : null}

        {operation.parameters.length > 0 ? (
          <section>
            <h4>Parâmetros</h4>
            <ParameterTable parameters={operation.parameters} />
          </section>
        ) : null}

        {operation.requestBody ? (
          <section>
            <h4>Corpo da requisição</h4>
            <p>
              {operation.requestBody.required ? 'Obrigatório. ' : ''}
              {operation.requestBody.description || 'Sem descrição.'}
              {operation.requestBody.contentTypes.length > 0
                ? ` (${operation.requestBody.contentTypes.join(', ')})`
                : ''}
            </p>
            <SchemaView schema={operation.requestBody.schema} />
            <ExampleBlock example={requestExample} />
          </section>
        ) : null}

        {operation.responses.length > 0 ? (
          <section>
            <h4>Respostas</h4>
            <div className="spec-response-list">
              {operation.responses.map((r, index) => (
                <ResponseBlock
                  key={`${r.statusCode || 'resp'}-${index}`}
                  response={r}
                  fallbackExample={index === primarySuccessIndex ? operation.responseExample : null}
                />
              ))}
            </div>
          </section>
        ) : null}

        {operation.securityRequirements.length > 0 ? (
          <section>
            <h4>Autenticação</h4>
            <ul className="spec-response-list">
              {operation.securityRequirements.map((s) => (
                <li key={s.name}>
                  <code>{s.name}</code>
                  {s.scopes.length > 0 ? ` — escopos: ${s.scopes.join(', ')}` : ''}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </details>
  )
}

type OperationGroup = {
  tag: string
  description: string
  operations: OperationMeta[]
}

const UNTAGGED_GROUP = 'Sem categoria'

/**
 * Agrupa cada operação sob a sua primeira tag não vazia (ou "Sem categoria").
 * Ordem dos grupos: tags na ordem declarada na spec, depois as demais tags
 * encontradas (alfabética), e por fim o grupo sem categoria.
 */
function groupOperationsByTag(
  operations: OperationMeta[],
  tags: TagMeta[],
): OperationGroup[] {
  const descByTag = new Map(tags.map((t) => [t.name, t.description]))
  const buckets = new Map<string, OperationMeta[]>()

  for (const op of operations) {
    const tag = op.tags.find((t) => t.trim() !== '') ?? UNTAGGED_GROUP
    const bucket = buckets.get(tag)
    if (bucket) bucket.push(op)
    else buckets.set(tag, [op])
  }

  const specOrder = tags.map((t) => t.name).filter((name) => buckets.has(name))
  const rest = [...buckets.keys()]
    .filter((name) => !descByTag.has(name) && name !== UNTAGGED_GROUP)
    .sort((a, b) => a.localeCompare(b))
  const order = [...specOrder, ...rest]
  if (buckets.has(UNTAGGED_GROUP)) order.push(UNTAGGED_GROUP)

  return order.map((tag) => ({
    tag,
    description: descByTag.get(tag) ?? '',
    operations: buckets.get(tag) ?? [],
  }))
}

function ServerList({ servers }: { servers: ServerMeta[] }) {
  if (servers.length === 0) return null
  return (
    <div className="spec-servers">
      <h3>Servidores</h3>
      <ul>
        {servers.map((s) => (
          <li key={s.url}>
            <code>{s.url}</code>
            {s.description ? ` — ${s.description}` : ''}
          </li>
        ))}
      </ul>
    </div>
  )
}

function OperationsSection({
  operations,
  tags,
}: {
  operations: OperationMeta[]
  tags: TagMeta[]
}) {
  if (operations.length === 0) return null

  const hasTags = operations.some((op) => op.tags.some((t) => t.trim() !== ''))
  if (!hasTags) {
    return (
      <div className="spec-operations">
        <h3>Operações ({operations.length})</h3>
        {operations.map((op, index) => (
          <OperationDetail key={`${op.method}-${op.path}-${index}`} operation={op} />
        ))}
      </div>
    )
  }

  const groups = groupOperationsByTag(operations, tags)
  return (
    <div className="spec-operations">
      <nav className="spec-tag-nav" aria-label="Operações por tag">
        {groups.map((group, index) => (
          <a key={`nav-${index}`} href={`#spec-tag-${index}`}>
            {group.tag} ({group.operations.length})
          </a>
        ))}
      </nav>
      {groups.map((group, index) => (
        <section key={`group-${index}`} id={`spec-tag-${index}`} className="spec-tag-group">
          <h3>{group.tag}</h3>
          {group.description ? <p className="spec-tag-desc">{group.description}</p> : null}
          {group.operations.map((op, opIndex) => (
            <OperationDetail key={`${op.method}-${op.path}-${opIndex}`} operation={op} />
          ))}
        </section>
      ))}
    </div>
  )
}

function SchemaGallery({ schemas }: { schemas: SchemaNode[] }) {
  if (schemas.length === 0) return null
  return (
    <div className="spec-schemas">
      <h3>Modelos ({schemas.length})</h3>
      {schemas.map((s, index) => (
        <details className="spec-operation" key={`${s.name || 'schema'}-${index}`}>
          <summary>
            <code className="spec-op-path">{s.name || schemaTypeLabel(s)}</code>
            <span className="spec-op-title">{schemaTypeLabel(s)}</span>
          </summary>
          <div className="spec-operation-body">
            <SchemaView schema={s} />
          </div>
        </details>
      ))}
    </div>
  )
}

function WebhookList({ webhooks }: { webhooks: WebhookMeta[] }) {
  if (webhooks.length === 0) return null
  return (
    <div className="spec-webhooks">
      <h3>Webhooks ({webhooks.length})</h3>
      {webhooks.map((w, index) => (
        <OperationDetail key={`${w.name || 'webhook'}-${index}`} operation={w} name={w.name} />
      ))}
    </div>
  )
}

export function ApiSpecViewer({
  operations,
  servers,
  tags,
  schemas,
  webhooks,
}: {
  operations?: OperationMeta[]
  servers?: ServerMeta[]
  tags?: TagMeta[]
  schemas?: SchemaNode[]
  webhooks?: WebhookMeta[]
}) {
  const ops = operations ?? []
  const srv = servers ?? []
  const tagList = tags ?? []
  const schemaList = schemas ?? []
  const webhookList = webhooks ?? []

  const empty =
    ops.length === 0 &&
    srv.length === 0 &&
    schemaList.length === 0 &&
    webhookList.length === 0

  if (empty) {
    return (
      <section className="spec-viewer" aria-label="Especificação da API">
        <h2>Especificação</h2>
        <p className="form-hint">Esta API ainda não tem uma especificação OpenAPI publicada.</p>
      </section>
    )
  }

  return (
    <section className="spec-viewer" aria-label="Especificação da API">
      <h2>Especificação</h2>
      <ServerList servers={srv} />
      <OperationsSection operations={ops} tags={tagList} />
      <SchemaGallery schemas={schemaList} />
      <WebhookList webhooks={webhookList} />
    </section>
  )
}
