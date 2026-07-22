import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import {
  FELVETEL_RETENTION_DEFAULT_DAYS,
  FELVETEL_RETENTION_MIN_DAYS,
  FELVETEL_RETENTION_MAX_DAYS,
  effectiveRetentionDays,
  retentionDaysToApproxYears,
} from '@/lib/retention'

// null = nincs egyedi limit (reset az alapértelmezettre); egyébként a megengedett sávon belüli egész.
const PutSchema = z.object({
  felvetelRetentionDays: z.union([
    z.null(),
    z.number().int().min(FELVETEL_RETENTION_MIN_DAYS).max(FELVETEL_RETENTION_MAX_DAYS),
  ]),
})

/** Aktuális retenciós beállítás — csak OWNER-nél van saját érték, alkalmazottnál a tulaj beállítása érvényes. */
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const user = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { felvetelRetentionDays: true },
  })

  const felvetelRetentionDays = user?.felvetelRetentionDays ?? null
  const effectiveDays = effectiveRetentionDays(felvetelRetentionDays)

  return NextResponse.json({
    felvetelRetentionDays,
    effectiveDays,
    approxYears: retentionDaysToApproxYears(effectiveDays),
    defaultDays: FELVETEL_RETENTION_DEFAULT_DAYS,
    minDays: FELVETEL_RETENTION_MIN_DAYS,
    maxDays: FELVETEL_RETENTION_MAX_DAYS,
  })
}

/** Retenciós idő módosítása — csak OWNER, csak a saját (workshop-szintű) beállítás. */
export async function PUT(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.role !== 'OWNER') {
    return NextResponse.json({ error: 'Csak a tulajdonos módosíthatja' }, { status: 403 })
  }

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 }) }
  const parsed = PutSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adat' }, { status: 400 })

  await prisma.user.update({
    where: { id: session.userId },
    data: { felvetelRetentionDays: parsed.data.felvetelRetentionDays },
  })

  const effectiveDays = effectiveRetentionDays(parsed.data.felvetelRetentionDays)

  return NextResponse.json({
    ok: true,
    felvetelRetentionDays: parsed.data.felvetelRetentionDays,
    effectiveDays,
    approxYears: retentionDaysToApproxYears(effectiveDays),
  })
}
