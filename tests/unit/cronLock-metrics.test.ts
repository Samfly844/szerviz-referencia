import { vi, describe, test, expect, beforeEach } from 'vitest'

// 3B/3C (ws2-coverage-audit.md): cron-eredmény naplózás + limit-gauge snapshot,
// mindkettő a SystemFlag táblán át (a meglévő cron-lock mintát követve).
const h = vi.hoisted(() => {
  const rows = new Map<string, { key: string; value: string; updatedAt: Date }>()
  const prisma = {
    systemFlag: {
      upsert: async ({ where, create, update }: { where: { key: string }; create: { key: string; value: string }; update: { value: string } }) => {
        const existing = rows.get(where.key)
        if (existing) { existing.value = update.value; existing.updatedAt = new Date(); return existing }
        const row = { key: create.key, value: create.value, updatedAt: new Date() }
        rows.set(create.key, row)
        return row
      },
      findMany: async ({ where }: { where: { key: { startsWith: string } } }) =>
        Array.from(rows.values()).filter(r => r.key.startsWith(where.key.startsWith)),
      findUnique: async ({ where }: { where: { key: string } }) => rows.get(where.key) ?? null,
    },
  }
  return { rows, prisma }
})

vi.mock('@/lib/prisma', () => ({ default: h.prisma }))

import { recordCronResult, getCronResults, saveLimitGaugeSnapshot, getLimitGaugeSnapshot } from '../../lib/cronLock'

beforeEach(() => { h.rows.clear() })

describe('recordCronResult / getCronResults', () => {
  test('siker rögzítése után visszaadja a job státuszát és időtartamát', async () => {
    await recordCronResult('security-monitor', 'ok', 1234)
    const results = await getCronResults()
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ job: 'security-monitor', status: 'ok', durationMs: 1234 })
    expect(results[0].finishedAt).toBeTruthy()
  })

  test('ismételt hívás felülírja (upsert), nem duplikál', async () => {
    await recordCronResult('fraud-scan', 'ok', 100)
    await recordCronResult('fraud-scan', 'error', 500)
    const results = await getCronResults()
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ job: 'fraud-scan', status: 'error', durationMs: 500 })
  })

  test('több cron-job egymástól függetlenül jelenik meg', async () => {
    await recordCronResult('kpi-report', 'ok', 50)
    await recordCronResult('reminders', 'ok', 75)
    const jobs = (await getCronResults()).map(r => r.job).sort()
    expect(jobs).toEqual(['kpi-report', 'reminders'])
  })
})

describe('saveLimitGaugeSnapshot / getLimitGaugeSnapshot', () => {
  test('nincs snapshot → null', async () => {
    expect(await getLimitGaugeSnapshot()).toBeNull()
  })

  test('mentés után visszaolvasható a snapshot', async () => {
    await saveLimitGaugeSnapshot({
      warning: { users: 2, videos: 1, storage: 0 },
      critical: { users: 0, videos: 0, storage: 1 },
      checkedAt: '2026-07-12T00:00:00.000Z',
    })
    const snap = await getLimitGaugeSnapshot()
    expect(snap).toEqual({
      warning: { users: 2, videos: 1, storage: 0 },
      critical: { users: 0, videos: 0, storage: 1 },
      checkedAt: '2026-07-12T00:00:00.000Z',
    })
  })
})
