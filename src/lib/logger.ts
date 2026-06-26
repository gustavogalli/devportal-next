// Logger estruturado JSON — substitui `console.error` ad-hoc espalhado em 20+
// route handlers. Cloud Logging (Cloud Ops Agent) parseia campos estruturados
// p/ filtros / alertas / SLOs sem regex hell.
//
// Padrão saída: JSON com `severity`, `timestamp`, `scope`, `message`, `...details`.
// Usa stderr p/ ERROR+WARN (Cloud Logging mapea pra severity ERROR), stdout p/ INFO/DEBUG.
//
// USAGE:
//   logger.error('apps_list_failed', 'Failed to fetch apps', { requestId, userId, statusCode: 502 })
//   logger.info('user_login', 'User logged in', { userId, requestId })

type LogLevel = 'debug' | 'info' | 'warn' | 'error'

type LogDetails = Record<string, unknown>

function emit(level: LogLevel, scope: string, message: string, details?: LogDetails): void {
  const entry = {
    severity: level.toUpperCase(),
    timestamp: new Date().toISOString(),
    scope,
    message,
    ...(details ?? {}),
  }
  const line = JSON.stringify(entry)
  if (level === 'error' || level === 'warn') {
    console.error(line)
  } else {
    console.log(line)
  }
}

export const logger = {
  debug(scope: string, message: string, details?: LogDetails): void {
    if (process.env.LOG_LEVEL === 'debug') emit('debug', scope, message, details)
  },
  info(scope: string, message: string, details?: LogDetails): void {
    emit('info', scope, message, details)
  },
  warn(scope: string, message: string, details?: LogDetails): void {
    emit('warn', scope, message, details)
  },
  error(scope: string, message: string, details?: LogDetails): void {
    emit('error', scope, message, details)
  },
}
