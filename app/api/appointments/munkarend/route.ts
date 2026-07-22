import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import { WorkingHoursSchema } from '@/lib/schemas'

const DEFAULTS = [
  { nap: 0, kezdes: '08:00', vege: '17:00', aktiv: true, slotPerc: 60 },
  { nap: 1, kezdes: '08:00', vege: '17:00', aktiv: true, slotPerc: 60 },
  { nap: 2, kezdes: '08:00', vege: '17:00', aktiv: true, slotPerc: 60 },
  { nap: 3, kezdes: '08:00', vege: '17:00', aktiv: true, slotPerc: 60 },
  { nap: 4, kezdes: '08:00', vege: '17:00', aktiv: true, slotPerc: 60 },
  { nap: 5, kezdes: '08:00', vege: '13:00', aktiv: false, slotPerc: 60 },
  { nap: 6, kezdes: '08:00', vege: '12:00', aktiv: false, slotPerc: 60 },
]

async function ensureWorkingHours(userId: string) {
  const existing = await prisma.workingHours.findMany({ where: { userId } })
  if (existing.length >= 7) return existing

  const existingDays = new Set(existing.map(e => e.nap))
  const toCreate = DEFAULTS.filter(d => !existingDays.has(d.nap))
  if (toCreate.length > 0) {
    await prisma.workingHours.createMany({
      data: toCreate.map(d => ({ ...d, userId })),
    })
  }
  return prisma.workingHours.findMany({ where: { userId }, orderBy: { nap: 'asc' } })
}

export async function GET(_req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const wh = await ensureWorkingHours(ownerId)
  return NextResponse.json(wh.sort((a, b) => a.nap - b.nap))
}

export async function POST(req: NextRequest) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const body = await req.json()
  const parsed = WorkingHoursSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  await Promise.all(
    parsed.data.map(d =>
      prisma.workingHours.upsert({
        where: { userId_nap: { userId: ownerId, nap: d.nap } },
        create: { userId: ownerId, ...d },
        update: { kezdes: d.kezdes, vege: d.vege, aktiv: d.aktiv, slotPerc: d.slotPerc },
      })
    )
  )

  return NextResponse.json({ ok: true })
}
