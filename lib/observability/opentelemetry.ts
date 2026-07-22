import { randomUUID } from 'crypto';

const traceHeaderKeys = ['x-trace-id', 'traceparent', 'x-request-id'] as const;

export function resolveTraceId(headers: Headers): string {
  for (const key of traceHeaderKeys) {
    const value = headers.get(key);
    if (!value) continue;
    if (key === 'traceparent') {
      const parts = value.split('-');
      if (parts.length >= 2 && parts[1]) {
        return parts[1];
      }
    } else {
      return value;
    }
  }

  return randomUUID();
}

export function getLatencyMs(startedAt: number): number {
  return Math.round((performance.now() - startedAt) * 100) / 100;
}
