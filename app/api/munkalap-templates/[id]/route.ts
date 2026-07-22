import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { parseLayout } from '@/lib/munkalap/schema'

async function guard(id: string) {
  const session = await getSession()
  if (!session) return { error: NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 }) }
  if (session.role !== 'OWNER') return { error: NextResponse.json({ error: 'Csak a tulajdonos módosíthat' }, { status: 403 }) }
  const sub = await getSubscription(session.userId)
  if (!isFeatureEnabled(sub, 'munkalap_templates')) {
    return { error: NextResponse.json({ error: 'PRO/Enterprise szükséges' }, { status: 403 }) }
  }
  const ownerId = getWorkshopUserId(session)
  const tpl = await prisma.munkalapTemplate.findFirst({ where: { id, userId: ownerId } })
  if (!tpl) return { error: NextResponse.json({ error: 'Nem található' }, { status: 404 }) }
  return { ownerId, tpl }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const g = await guard(id)
  if (g.error) return g.error
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Érvénytelen adat' }, { status: 400 })

  if (body.alapertelmezett === true) {
    await prisma.munkalapTemplate.updateMany({ where: { userId: g.ownerId }, data: { alapertelmezett: false } })
  }
  const updated = await prisma.munkalapTemplate.update({
    where: { id },
    data: {
      ...(typeof body.nev === 'string' && body.nev.trim() ? { nev: body.nev.trim().slice(0, 80) } : {}),
      ...(body.layout !== undefined ? { layout: JSON.stringify(parseLayout(body.layout)) } : {}),
      ...(body.alapertelmezett === true ? { alapertelmezett: true } : {}),
    },
  })
  return NextResponse.json({ ok: true, id: updated.id })
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const g = await guard(id)
  if (g.error) return g.error
  await prisma.munkalapTemplate.delete({ where: { id } })
  if (g.tpl.alapertelmezett) {
    const next = await prisma.munkalapTemplate.findFirst({ where: { userId: g.ownerId }, orderBy: { sorrend: 'asc' } })
    if (next) await prisma.munkalapTemplate.update({ where: { id: next.id }, data: { alapertelmezett: true } })
  }
  return NextResponse.json({ ok: true })
}
