import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import { FelvetelUpdateSchema } from '@/lib/schemas'
import { authorize } from '@/lib/authorize'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive || !canAccess(sub, 'videocheck')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const { id } = await params
  // Egységes workshop-szkópolás (WR-05): a lista- és részletoldalak is
  // getWorkshopUserId-vel kérdeznek — munkatárs session is eléri a műhely felvételeit.
  const f = await prisma.felvetel.findUnique({ where: { id, userId: getWorkshopUserId(session) }, include: { auto: true } })
  if (!f) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  return NextResponse.json(f)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('felvetel:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session

  const { id } = await params
  const existing = await prisma.felvetel.findUnique({ where: { id, userId: getWorkshopUserId(session) } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive || !canAccess(sub, 'felvetelek_new')) {
    return NextResponse.json({ error: 'Ehhez Professzionális csomag szükséges' }, { status: 403 })
  }

  const body = await req.json()
  const parsed = FelvetelUpdateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  // A userId a where-ben is (nem csak az előzetes findUnique-ban) — TOCTOU-biztos
  // tenant-scope, a DELETE ág mintájára.
  const updated = await prisma.felvetel.update({
    where: { id, userId: getWorkshopUserId(session) },
    data: parsed.data,
  })

  return NextResponse.json(updated)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('felvetel:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session

  const { id } = await params
  const workshopUserId = getWorkshopUserId(session)
  const existing = await prisma.felvetel.findUnique({ where: { id, userId: workshopUserId } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  await prisma.felvetel.delete({ where: { id, userId: workshopUserId } })
  return NextResponse.json({ ok: true })
}
