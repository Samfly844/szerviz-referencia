import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { AutoSchema } from '@/lib/schemas'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'autok')) {
    return NextResponse.json({ error: 'Ehhez Professzionális csomag szükséges' }, { status: 403 })
  }

  const autok = await prisma.auto.findMany({
    where: { userId: ownerId },
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { felvetelek: true } } },
  })

  return NextResponse.json(autok)
}

export async function POST(req: NextRequest) {
  const auth = await authorize('auto:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'autok')) {
    return NextResponse.json({ error: 'Ehhez Professzionális csomag szükséges' }, { status: 403 })
  }

  const body = await req.json()
  const parsed = AutoSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Érvénytelen adatok' }, { status: 400 })
  }

  const { muszakiLejarat, ...rest } = parsed.data
  const auto = await prisma.auto.create({
    data: {
      userId: ownerId,
      ...rest,
      muszakiLejarat: muszakiLejarat ? new Date(muszakiLejarat) : null,
    },
  })

  return NextResponse.json(auto, { status: 201 })
}
