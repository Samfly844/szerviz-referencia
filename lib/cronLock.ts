// Distributed cron lock — megakadályozza, hogy párhuzamos instance-ok egyszerre
// futtassák ugyanazt a cron job-ot. SystemFlag @id unique constraint-re épít:
// az INSERT konfliktus (P2002) jelzi, hogy a lock már foglalt.
// Működik SQLite-on (dev) és PostgreSQL-en (prod) egyaránt.

import prisma from '@/lib/prisma'
import { logger } from '@/lib/observability/logger'

const LOCK_PREFIX = 'cron:lock:'
// A lock legfeljebb ennyi ms-ig él. Ha a folyamat leáll és nem szabadítja fel,
// a következő indítás után ez az idő elteltével újra megpróbálható.
const LOCK_TTL_MS = 10 * 60 * 1000 // 10 perc

/**
 * Megpróbál lockot szerezni a megadott cron job számára.
 * - Ha sikerül: true-t ad vissza (a job futhat).
 * - Ha a lock már foglalt: false (hívónak vissza kell térni).
 * - Lejárt (TTL túllépett) lockot automatikusan törli és újrapróbálja.
 */
export async function tryAcquireCronLock(name: string): Promise<boolean> {
  const key = `${LOCK_PREFIX}${name}`
  const now = new Date()
  const expiresBefore = new Date(now.getTime() - LOCK_TTL_MS)

  // Lejárt lock törlése (crash/restart után maradék lock).
  await prisma.systemFlag.deleteMany({
    where: { key, updatedAt: { lt: expiresBefore } },
  })

  // Atomikus lock-foglalás: csak az első CREATE sikerül, a többi P2002-t kap.
  try {
    await prisma.systemFlag.create({
      data: { key, value: 'locked' },
    })
    return true
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'P2002') {
      logger.info('cron.lock.busy', { cron: name })
      return false
    }
    throw e
  }
}

/** Lock felszabadítása — finally blokkban hívandó. */
export async function releaseCronLock(name: string): Promise<void> {
  await prisma.systemFlag.deleteMany({
    where: { key: `${LOCK_PREFIX}${name}` },
  })
}

// ── Cron-eredmény naplózás (3. rész — metrika-bővítés, ws2-coverage-audit.md) ──────
//
// A cron-ok kimenetele (siker/hiba, időtartam) eddig csak stdout-logba ment, sehol
// nem perzisztálódott — a /api/metrics scrape-nek nem volt honnan kiolvasnia. A
// meglévő SystemFlag táblát bővítjük (ugyanaz a minta, mint a lock: kulcs-érték).
// Centralizált itt, NEM 7 helyen duplikálva a JSON-szerializációt/deszerializációt.

const RESULT_PREFIX = 'cron:lastrun:'

export interface CronResult {
  job: string
  status: 'ok' | 'error'
  finishedAt: string
  durationMs: number
}

/** A cron job futásának eredményét menti — a route finally/catch ágából hívandó. */
export async function recordCronResult(name: string, status: 'ok' | 'error', durationMs: number): Promise<void> {
  const key = `${RESULT_PREFIX}${name}`
  const value = JSON.stringify({ status, finishedAt: new Date().toISOString(), durationMs })
  try {
    await prisma.systemFlag.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    })
  } catch (e) {
    // Best-effort — a metrika-perzisztálás hibája ne buktassa a cron futását.
    logger.warn('cron.record_result_failed', { error: String(e), job: name })
  }
}

/** Minden ismert cron-job utolsó eredménye — O(1) `collectMetrics()`-nek (nem N cron-onkénti külön query). */
export async function getCronResults(): Promise<CronResult[]> {
  const rows = await prisma.systemFlag.findMany({
    where: { key: { startsWith: RESULT_PREFIX } },
  })
  const out: CronResult[] = []
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value) as { status?: string; finishedAt?: string; durationMs?: number }
      if (parsed.status !== 'ok' && parsed.status !== 'error') continue
      out.push({
        job: row.key.slice(RESULT_PREFIX.length),
        status: parsed.status,
        finishedAt: parsed.finishedAt ?? row.updatedAt.toISOString(),
        durationMs: typeof parsed.durationMs === 'number' ? parsed.durationMs : 0,
      })
    } catch { /* malformed sor kihagyva */ }
  }
  return out
}

// ── Csomag-limithez közeledő workshopok gauge-je (3C rész) ────────────────────────
//
// A napi `limit-warnings` cron MÁR kiszámolja minden aktív előfizetésre a
// users/videos/storage használat/limit arányt — csak eddig nem perzisztálta.
// EXPLICIT teljesítmény-döntés (ws2-coverage-audit.md): a snapshotot a cron menti
// (napi 1x), `collectMetrics()` csak EBBŐL az egy sorból olvas — SOHA nem hívja
// `getWorkshopUsage()`-t élő scrape-nél (ami N aktív előfizetésnél N×3 lekérdezést
// jelentene minden Prometheus-scrape-nél, tipikusan 15-60s-onként).

const LIMIT_GAUGE_KEY = 'cron:limit-gauge'

export interface LimitGaugeCounts {
  users: number
  videos: number
  storage: number
}

export interface LimitGaugeSnapshot {
  warning: LimitGaugeCounts
  critical: LimitGaugeCounts
  checkedAt: string
}

export async function saveLimitGaugeSnapshot(snapshot: LimitGaugeSnapshot): Promise<void> {
  const value = JSON.stringify(snapshot)
  try {
    await prisma.systemFlag.upsert({
      where: { key: LIMIT_GAUGE_KEY },
      create: { key: LIMIT_GAUGE_KEY, value },
      update: { value },
    })
  } catch (e) {
    logger.warn('cron.save_limit_gauge_failed', { error: String(e) })
  }
}

export async function getLimitGaugeSnapshot(): Promise<LimitGaugeSnapshot | null> {
  const row = await prisma.systemFlag.findUnique({ where: { key: LIMIT_GAUGE_KEY } })
  if (!row) return null
  try {
    return JSON.parse(row.value) as LimitGaugeSnapshot
  } catch {
    return null
  }
}
