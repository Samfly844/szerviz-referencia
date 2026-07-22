import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { AutoSchema } from '@/lib/schemas'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'autok')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const { id } = await params
  const auto = await prisma.auto.findUnique({
    where: { id, userId: ownerId },
    include: {
      felvetelek: { orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, rendszam: true, statusz: true, createdAt: true } },
    },
  })

  if (!auto) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  return NextResponse.json(auto)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('auto:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const { id } = await params
  const existing = await prisma.auto.findUnique({ where: { id, userId: ownerId } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const body = await req.json()
  const parsed = AutoSchema.partial().safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const { muszakiLejarat, ...rest } = parsed.data
  const updated = await prisma.auto.update({
    where: { id },
    data: {
      ...rest,
      ...(muszakiLejarat !== undefined ? { muszakiLejarat: muszakiLejarat ? new Date(muszakiLejarat) : null } : {}),
    },
  })

  return NextResponse.json(updated)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('auto:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const { id } = await params
  const existing = await prisma.auto.findUnique({ where: { id, userId: ownerId } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  await prisma.auto.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
