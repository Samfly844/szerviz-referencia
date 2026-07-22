import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { parseLayout } from '@/lib/munkalap/schema'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  const ownerId = getWorkshopUserId(session)
  const rows = await prisma.munkalapTemplate.findMany({
    where: { userId: ownerId, aktiv: true },
    orderBy: { sorrend: 'asc' },
  })
  return NextResponse.json(rows.map(r => ({
    id: r.id, nev: r.nev, tipus: r.tipus, forras: r.forras,
    alapertelmezett: r.alapertelmezett, sorrend: r.sorrend,
    layout: parseLayout(r.layout),
  })))
}

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  if (session.role !== 'OWNER') return NextResponse.json({ error: 'Csak a tulajdonos hozhat létre sablont' }, { status: 403 })

  const sub = await getSubscription(session.userId)
  if (!isFeatureEnabled(sub, 'munkalap_templates')) {
    return NextResponse.json({ error: 'A sablon-szerkesztő PRO és Enterprise csomaggal érhető el.' }, { status: 403 })
  }

  const body = await req.json().catch(() => null)
  if (!body || typeof body.nev !== 'string' || !body.nev.trim()) {
    return NextResponse.json({ error: 'Érvénytelen adat' }, { status: 400 })
  }
  const layout = parseLayout(body.layout)
  const ownerId = getWorkshopUserId(session)
  const count = await prisma.munkalapTemplate.count({ where: { userId: ownerId } })
  const created = await prisma.munkalapTemplate.create({
    data: {
      userId: ownerId,
      nev: body.nev.trim().slice(0, 80),
      tipus: 'munkalap',
      forras: body.forras === 'upload' ? 'upload' : 'preset',
      layout: JSON.stringify(layout),
      alapertelmezett: count === 0,
      sorrend: count,
    },
  })
  return NextResponse.json({ id: created.id, alapertelmezett: created.alapertelmezett })
}
