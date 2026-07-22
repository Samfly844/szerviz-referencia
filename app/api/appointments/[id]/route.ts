import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import prisma from '@/lib/prisma'
import { AppointmentUpdateSchema } from '@/lib/schemas'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const { id } = await params
  const a = await prisma.appointment.findUnique({ where: { id, userId: ownerId } })
  if (!a) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  return NextResponse.json(a)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('appointment:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const { id } = await params
  const existing = await prisma.appointment.findUnique({ where: { id, userId: ownerId } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const body = await req.json()
  const parsed = AppointmentUpdateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  // Multi-tenant izoláció: a liftId csak a saját workshop liftje lehet (WR-03).
  if (parsed.data.liftId) {
    const lift = await prisma.lift.findFirst({
      where: { id: parsed.data.liftId, userId: ownerId },
      select: { id: true },
    })
    if (!lift) return NextResponse.json({ error: 'Ismeretlen emelő' }, { status: 400 })
  }

  const { datum, ...rest } = parsed.data
  const updated = await prisma.appointment.update({
    where: { id },
    data: {
      ...rest,
      ...(datum ? { datum: new Date(datum) } : {}),
    },
  })

  return NextResponse.json(updated)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('appointment:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const { id } = await params
  const existing = await prisma.appointment.findUnique({ where: { id, userId: ownerId } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  await prisma.appointment.delete({ where: { id, userId: ownerId } })
  return NextResponse.json({ ok: true })
}
