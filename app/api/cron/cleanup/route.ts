import { NextRequest, NextResponse } from 'next/server'
import { DeleteObjectsCommand } from '@aws-sdk/client-s3'
import prisma from '@/lib/prisma'
import { r2, R2_BUCKET } from '@/lib/r2'
import { logger } from '@/lib/observability/logger'
import { requireCronSecret } from '@/lib/cronAuth'
import { tryAcquireCronLock, releaseCronLock } from '@/lib/cronLock'
import { audit } from '@/lib/audit'
import { CLOSED_STATUSES } from '@/lib/felvetelStatus'
import {
  FELVETEL_RETENTION_DEFAULT_DAYS,
  retentionCutoffDate,
  groupCustomRetentionUsers,
  isPurgeEligible,
} from '@/lib/retention'

// Hívás: POST /api/cron/cleanup  Authorization: Bearer <CRON_SECRET>
// Naponta egyszer futtatandó.

async function deleteR2Files(fajlokJson: string | null): Promise<void> {
  if (!fajlokJson) return
  let fajlok: Array<{ public_id?: string }> = []
  try { fajlok = JSON.parse(fajlokJson) } catch { return }
  const keys = fajlok.map(f => f.public_id).filter(Boolean) as string[]
  if (keys.length === 0) return
  await r2.send(new DeleteObjectsCommand({
    Bucket: R2_BUCKET,
    Delete: { Objects: keys.map(Key => ({ Key })), Quiet: true },
  }))
}

interface FelvetelPurgeCandidate {
  id: string
  userId: string
  fajlok: string | null
  createdAt: Date
  statusz: string
}

/**
 * Egy csoport (azonos cutoff-idejű workshopok) jogosult felvételeit törli.
 *
 * Sorrend, szándékosan:
 *   1. `isPurgeEligible()` — belt-and-suspenders alkalmazás-oldali újraellenőrzés (TOCTOU: ha a
 *      lekérdezés óta valaki visszaállította a munkát aktívra, itt kiesik a jelölt).
 *   2. Atomi feltételes DB-törlés (`deleteMany` a státusz+cutoff feltétellel ÚJRA ellenőrizve, nem
 *      csupasz `id` alapján) — ez a tényleges TOCTOU-védelem race-helyzet ellen az adatbázis szintjén.
 *   3. R2-fájltörlés CSAK a DB-törlés sikere UTÁN, hogy race esetén SOSE maradjon árva, törölt
 *      fájlra mutató, még élő DB-rekord (fordított sorrend ezt kockáztatná).
 *   4. `audit()` — minden ténylegesen törölt felvételhez.
 */
async function purgeGroup(
  candidates: FelvetelPurgeCandidate[],
  cutoff: Date,
  retentionDays: number,
): Promise<{ deleted: number; errors: number }> {
  let deleted = 0
  let errors = 0

  for (const f of candidates) {
    if (!isPurgeEligible(f, cutoff)) continue

    try {
      const result = await prisma.felvetel.deleteMany({
        where: {
          id: f.id,
          createdAt: { lte: cutoff },
          statusz: { in: [...CLOSED_STATUSES] },
        },
      })
      if (result.count === 0) continue // már törölve, vagy race miatt időközben már nem jogosult

      try {
        await deleteR2Files(f.fajlok)
      } catch (r2err) {
        // A DB-rekord már törölve — az R2-fájl árva maradhat (tárhely-veszteség), de ez ELFOGADHATÓ
        // a fordítottjával (törölt fájlra mutató, még élő DB-rekord) szemben.
        logger.error('cron.cleanup.retention_r2_error', { felvetelId: f.id, error: String(r2err) })
      }

      await audit({
        action: 'DELETE',
        entity: 'Felvetel',
        entityId: f.id,
        userId: f.userId,
        details: {
          reason: 'retention_expired',
          retentionDays,
          cutoff: cutoff.toISOString(),
          statusz: f.statusz,
        },
      })

      deleted++
    } catch (err) {
      errors++
      logger.error('cron.cleanup.retention_purge_error', { felvetelId: f.id, error: String(err) })
    }
  }

  return { deleted, errors }
}

export async function POST(req: NextRequest) {
  const denied = requireCronSecret(req)
  if (denied) return denied
  if (!await tryAcquireCronLock('cleanup')) return NextResponse.json({ skipped: true })

  try {
  const now = new Date()
  let deletedFelvetelek = 0
  let deletedAutok = 0
  let deletedExpired = 0

  // ── 1. Lejárt előfizetések adatainak törlése (30 nap után) ──────────────────
  const expiredSubs = await prisma.subscription.findMany({
    where: { dataDeletesAt: { lte: now }, dataPurgedAt: null },
    select: { userId: true },
  })

  let purgeErrors = 0
  for (const { userId } of expiredSubs) {
    try {
      const felvetelek = await prisma.felvetel.findMany({
        where: { userId },
        select: { id: true, fajlok: true },
      })
      for (const f of felvetelek) {
        await deleteR2Files(f.fajlok)
      }
      const [f, a] = await Promise.all([
        prisma.felvetel.deleteMany({ where: { userId } }),
        prisma.auto.deleteMany({ where: { userId } }),
      ])
      deletedFelvetelek += f.count
      deletedAutok += a.count
      // Audit minden ténylegesen törölt felvételhez — a DB-törlés (fenti Promise.all) sikere UTÁN.
      for (const felv of felvetelek) {
        await audit({
          action: 'DELETE',
          entity: 'Felvetel',
          entityId: felv.id,
          userId,
          details: { reason: 'subscription_data_purge' },
        })
      }
      // dataPurgedAt csak akkor kerül beállításra, ha R2 + DB törlés egyaránt sikerült.
      // Hiba esetén NULL marad → következő cron-futás újra megpróbálja (idempotens).
      await prisma.subscription.update({
        where: { userId },
        data: { dataPurgedAt: now },
      })
    } catch (err) {
      purgeErrors++
      logger.error('cron.cleanup.user_purge_error', { userId, error: String(err) })
    }
  }

  // ── 2. Retenciós idő lejárt + lezárt munkához tartozó felvételek törlése ────
  // Workshop-szinten konfigurálható (User.felvetelRetentionDays), null = 5 éves (1825 nap)
  // alapértelmezett — lásd lib/retention.ts. N+1-mentes: az egyedi retenciót beállító workshopok
  // napérték szerint csoportosítva (legfeljebb annyi lekérdezés, ahány egyedi napérték létezik),
  // a null-retenciós (alapértelmezett) workshopok EGY globális lekérdezéssel.
  let expiredErrors = 0

  const customUsers = await prisma.user.findMany({
    where: { felvetelRetentionDays: { not: null } },
    select: { id: true, felvetelRetentionDays: true },
  })
  const customGroups = groupCustomRetentionUsers(customUsers, now)
  const customUserIds = customUsers.map(u => u.id)

  for (const group of customGroups) {
    const candidates = await prisma.felvetel.findMany({
      where: {
        userId: { in: group.userIds },
        createdAt: { lte: group.cutoff },
        statusz: { in: [...CLOSED_STATUSES] },
      },
      select: { id: true, userId: true, fajlok: true, createdAt: true, statusz: true },
    })
    const { deleted, errors } = await purgeGroup(candidates, group.cutoff, group.days)
    deletedExpired += deleted
    expiredErrors += errors
  }

  const defaultCutoff = retentionCutoffDate(FELVETEL_RETENTION_DEFAULT_DAYS, now)
  const defaultCandidates = await prisma.felvetel.findMany({
    where: {
      ...(customUserIds.length > 0 ? { userId: { notIn: customUserIds } } : {}),
      createdAt: { lte: defaultCutoff },
      statusz: { in: [...CLOSED_STATUSES] },
    },
    select: { id: true, userId: true, fajlok: true, createdAt: true, statusz: true },
  })
  const { deleted: defaultDeleted, errors: defaultErrors } = await purgeGroup(
    defaultCandidates, defaultCutoff, FELVETEL_RETENTION_DEFAULT_DAYS,
  )
  deletedExpired += defaultDeleted
  expiredErrors += defaultErrors

  logger.info('cron.cleanup.done', {
    deletedSubFelvetelek: deletedFelvetelek,
    deletedAutok,
    deletedExpiredFelvetelek: deletedExpired,
    retentionCustomGroups: customGroups.length,
    purgeErrors,
    expiredErrors,
  })

  return NextResponse.json({
    deletedSubFelvetelek: deletedFelvetelek,
    deletedAutok,
    deletedExpiredFelvetelek: deletedExpired,
    purgeErrors,
    expiredErrors,
    message: `Kész. Lejárt előfizetés: ${expiredSubs.length}, retenció szerint törölt felvétel: ${deletedExpired}`,
  })
  } finally {
    await releaseCronLock('cleanup')
  }
}
