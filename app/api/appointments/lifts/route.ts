import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import { LiftSchema } from '@/lib/schemas'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const lifts = await prisma.lift.findMany({
    where: { userId: ownerId },
    orderBy: [{ sorrend: 'asc' }, { createdAt: 'asc' }],
  })

  return NextResponse.json(lifts)
}

export async function POST(req: NextRequest) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const body = await req.json()
  const parsed = LiftSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })
  }

  const lift = await prisma.lift.create({
    data: { ...parsed.data, userId: ownerId },
  })

  // Emelő beállításakor automatikusan minden napra nyitva 07:00–19:00,
  // ha az adott napra még nincs munkaidő (a meglévő beállítást nem írjuk felül).
  await prisma.workingHours.createMany({
    data: Array.from({ length: 7 }, (_, nap) => ({
      userId: ownerId, nap, kezdes: '07:00', vege: '19:00', aktiv: true, slotPerc: 60,
    })),
    skipDuplicates: true,
  })

  return NextResponse.json(lift, { status: 201 })
}
