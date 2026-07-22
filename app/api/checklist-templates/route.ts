import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { ChecklistTemplateSchema } from '@/lib/schemas'
import { authorize } from '@/lib/authorize'

// GET: a műhely összes checklist sablonja
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = session.workshopId ?? session.userId
  const templates = await prisma.checklistTemplate.findMany({
    where: { userId: ownerId },
    orderBy: [{ sorrend: 'asc' }, { createdAt: 'asc' }],
  })
  return NextResponse.json(templates.map((t) => ({ ...t, tetelek: safeParse(t.tetelek) })))
}

// POST: új sablon (Pro+ feature)
export async function POST(req: NextRequest) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session

  const sub = await getSubscription(session.userId)
  if (!isFeatureEnabled(sub, 'videocheck_templates')) {
    return NextResponse.json({ error: 'Ez a funkció a Pro csomagtól érhető el' }, { status: 403 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
  }
  const parsed = ChecklistTemplateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const ownerId = session.workshopId ?? session.userId
  const created = await prisma.checklistTemplate.create({
    data: {
      userId: ownerId,
      nev: parsed.data.nev,
      leiras: parsed.data.leiras || null,
      tetelek: JSON.stringify(parsed.data.tetelek),
      aktiv: parsed.data.aktiv,
      sorrend: parsed.data.sorrend,
    },
  })
  return NextResponse.json({ ...created, tetelek: safeParse(created.tetelek) })
}

function safeParse(s: string): unknown {
  try { return JSON.parse(s) } catch { return [] }
}
