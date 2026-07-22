import { describe, expect, it } from 'vitest';

import { getLatencyMs, resolveTraceId } from '../../lib/observability/opentelemetry';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('resolveTraceId', () => {
  it('prefers x-trace-id when present', () => {
    const headers = new Headers({ 'x-trace-id': 'abc-123' });
    expect(resolveTraceId(headers)).toBe('abc-123');
  });

  it('parses trace id from traceparent', () => {
    const headers = new Headers({
      traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'
    });
    expect(resolveTraceId(headers)).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
  });

  it('falls back to x-request-id before generating UUID', () => {
    const headers = new Headers({ 'x-request-id': 'req-99' });
    expect(resolveTraceId(headers)).toBe('req-99');
  });

  it('generates a UUID when no headers match', () => {
    const headers = new Headers();
    expect(resolveTraceId(headers)).toMatch(UUID_RE);
  });
});

describe('getLatencyMs', () => {
  it('returns non-negative rounded milliseconds', () => {
    const started = performance.now();
    const ms = getLatencyMs(started);
    expect(ms).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(ms)).toBe(true);
  });
});
