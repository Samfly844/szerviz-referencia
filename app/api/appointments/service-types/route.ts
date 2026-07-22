import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import { ServiceTypeSchema } from '@/lib/schemas'

async function guard() {
  const session = await getSession()
  if (!session) return { error: NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 }) }
  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) {
    return { error: NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 }) }
  }
  return { session }
}

export async function GET() {
  const g = await guard()
  if (g.error) return g.error
  const items = await prisma.serviceType.findMany({
    where: { userId: getWorkshopUserId(g.session) },
    orderBy: [{ sorrend: 'asc' }, { createdAt: 'asc' }],
  })
  return NextResponse.json(items)
}

export async function POST(req: NextRequest) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const parsed = ServiceTypeSchema.safeParse(await req.json())
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok', details: parsed.error.flatten() }, { status: 400 })
  }
  const { nev, idotartamPerc, szin, aktiv, sorrend } = parsed.data
  const created = await prisma.serviceType.create({
    data: {
      userId: getWorkshopUserId(session),
      nev,
      idotartamPerc,
      szin: szin || null,
      aktiv: aktiv ?? true,
      sorrend: sorrend ?? 0,
    },
  })
  return NextResponse.json(created, { status: 201 })
}
