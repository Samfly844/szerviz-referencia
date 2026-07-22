import { logger } from '@/lib/observability/logger';
import { recordUncaughtError } from '@/lib/observability/httpErrorCounter'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config')
    logger.info('Observability instrumentation active', {
      otelEnabled: process.env.ENABLE_OTEL === 'true',
      sentryEnabled: !!process.env.SENTRY_DSN,
    })
  }

  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config')
  }
}

// Sentry onRequestError hook — Next.js 15 App Router szerver hibák befogásához.
// 3A (ws2-coverage-audit.md): a meglévő hookot bővítjük egy in-memory
// crash-számlálóval (`http_uncaught_errors_total{runtime}`, lib/observability/httpErrorCounter.ts)
// — a Sentry-küldés VÁLTOZATLAN marad, ez csak egy plusz, olcsó mellékhatás.
export async function onRequestError(...args: unknown[]) {
  const runtime = process.env.NEXT_RUNTIME === 'edge' ? 'edge' : 'nodejs'
  recordUncaughtError(runtime)

  const sentry = await import('@sentry/nextjs')
  if (typeof sentry.captureRequestError === 'function') {
    ;(sentry.captureRequestError as (...a: unknown[]) => void)(...args)
  }
}
