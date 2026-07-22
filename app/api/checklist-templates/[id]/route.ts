import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { ChecklistTemplateSchema } from '@/lib/schemas'
import { authorize } from '@/lib/authorize'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = session.workshopId ?? session.userId
  const { id } = await params
  const t = await prisma.checklistTemplate.findFirst({ where: { id, userId: ownerId } })
  if (!t) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  return NextResponse.json({ ...t, tetelek: safeParse(t.tetelek) })
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session

  const sub = await getSubscription(session.userId)
  if (!isFeatureEnabled(sub, 'videocheck_templates')) {
    return NextResponse.json({ error: 'Ez a funkció a Pro csomagtól érhető el' }, { status: 403 })
  }

  const ownerId = session.workshopId ?? session.userId
  const { id } = await params
  const existing = await prisma.checklistTemplate.findFirst({ where: { id, userId: ownerId } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
  }
  const parsed = ChecklistTemplateSchema.partial().safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const { tetelek, leiras, ...rest } = parsed.data
  const updated = await prisma.checklistTemplate.update({
    where: { id },
    data: {
      ...rest,
      ...(leiras !== undefined ? { leiras: leiras || null } : {}),
      ...(tetelek !== undefined ? { tetelek: JSON.stringify(tetelek) } : {}),
    },
  })
  return NextResponse.json({ ...updated, tetelek: safeParse(updated.tetelek) })
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session

  const ownerId = session.workshopId ?? session.userId
  const { id } = await params
  const existing = await prisma.checklistTemplate.findFirst({ where: { id, userId: ownerId } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  await prisma.checklistTemplate.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}

function safeParse(s: string): unknown {
  try { return JSON.parse(s) } catch { return [] }
}
