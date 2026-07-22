type LogLevel = 'debug' | 'info' | 'warn' | 'error';

type LogContext = Record<string, unknown>;

const serviceName = process.env.OTEL_SERVICE_NAME ?? 'szerviz-api';

function write(level: LogLevel, message: string, context: LogContext = {}) {
  const logLine = {
    ts: new Date().toISOString(),
    level,
    service: serviceName,
    message,
    ...context
  };

  const serialized = JSON.stringify(logLine);
  if (level === 'error') {
    console.error(serialized);
    return;
  }

  if (level === 'warn') {
    console.warn(serialized);
    return;
  }

  console.log(serialized);
}

export const logger = {
  debug: (message: string, context?: LogContext) => write('debug', message, context),
  info: (message: string, context?: LogContext) => write('info', message, context),
  warn: (message: string, context?: LogContext) => write('warn', message, context),
  error: (message: string, context?: LogContext) => write('error', message, context)
};
