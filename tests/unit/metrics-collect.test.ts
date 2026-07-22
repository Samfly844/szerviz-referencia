import { vi, describe, test, expect, beforeEach } from 'vitest'

// 3. rész (ws2-coverage-audit.md): az új Prometheus blokkok (http_uncaught_errors_total,
// cron_job_last_*, workshops_near_plan_limit) megjelenése a collectMetrics() kimenetében.
const mocks = vi.hoisted(() => ({
  groupBy: vi.fn(),
  count: vi.fn(),
  getUncaughtErrorCounts: vi.fn(),
  getCronResults: vi.fn(),
  getLimitGaugeSnapshot: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  default: { auditLog: { groupBy: mocks.groupBy, count: mocks.count } },
}))
vi.mock('@/lib/cronLock', () => ({
  getCronResults: mocks.getCronResults,
  getLimitGaugeSnapshot: mocks.getLimitGaugeSnapshot,
}))
vi.mock('../../lib/observability/httpErrorCounter', () => ({
  getUncaughtErrorCounts: mocks.getUncaughtErrorCounts,
}))

import { collectMetrics } from '../../lib/observability/metrics'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.groupBy.mockResolvedValue([])
  mocks.count.mockResolvedValue(0)
  mocks.getUncaughtErrorCounts.mockReturnValue([{ runtime: 'nodejs', count: 3 }])
  mocks.getCronResults.mockResolvedValue([
    { job: 'security-monitor', status: 'ok', finishedAt: '2026-07-12T10:00:00.000Z', durationMs: 250 },
  ])
  mocks.getLimitGaugeSnapshot.mockResolvedValue({
    warning: { users: 1, videos: 0, storage: 2 },
    critical: { users: 0, videos: 1, storage: 0 },
    checkedAt: '2026-07-12T00:00:00.000Z',
  })
})

describe('collectMetrics — 3. rész új blokkok', () => {
  test('http_uncaught_errors_total tartalmazza a runtime labelt és értéket', async () => {
    const text = await collectMetrics()
    expect(text).toContain('# TYPE http_uncaught_errors_total counter')
    expect(text).toContain('http_uncaught_errors_total{runtime="nodejs"} 3')
  })

  test('cron_job_last_status / last_run / last_duration a getCronResults()-ból render-elődik', async () => {
    const text = await collectMetrics()
    expect(text).toContain('cron_job_last_status{job="security-monitor",status="ok"} 1')
    expect(text).toContain('cron_job_last_duration_ms{job="security-monitor"} 250')
    expect(text).toMatch(/cron_job_last_run_timestamp_seconds\{job="security-monitor"\} \d+/)
  })

  test('workshops_near_plan_limit mind a 6 resource×severity kombinációt kiírja', async () => {
    const text = await collectMetrics()
    expect(text).toContain('workshops_near_plan_limit{resource="users",severity="warning"} 1')
    expect(text).toContain('workshops_near_plan_limit{resource="videos",severity="critical"} 1')
    expect(text).toContain('workshops_near_plan_limit{resource="storage",severity="warning"} 2')
  })

  test('nincs limit-gauge snapshot (még nem futott a cron) → üres blokk, NEM dob hibát', async () => {
    mocks.getLimitGaugeSnapshot.mockResolvedValue(null)
    const text = await collectMetrics()
    expect(text).toContain('# HELP workshops_near_plan_limit')
    expect(text).toContain('workshops_near_plan_limit 0')
  })
})
