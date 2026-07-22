import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { creatorStamp } from '@/lib/attribution'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const ItemSchema = z.object({
  megnevezes: z.string().min(1).max(200),
  mennyiseg: z.number().min(0).max(99999),
  egyseg: z.string().max(20).default('db'),
  nettoAr: z.number().min(0).max(99999999),
  afaKulcs: z.number().min(0).max(27).default(27),
})

const CreateSchema = z.object({
  felvetelId: z.string().uuid().optional().nullable(),
  autoId: z.string().uuid().optional().nullable(),
  ugyfelNev: z.string().min(1).max(200),
  ugyfelEmail: z.string().email().max(200).optional().nullable(),
  ugyfelTelefon: z.string().max(50).optional().nullable(),
  rendszam: z.string().max(20).optional().nullable(),
  tetelek: z.array(ItemSchema).min(1).max(100),
  ervenyesIg: z.string().optional().nullable(),
  megjegyzes: z.string().max(2000).optional().nullable(),
  afaKulcs: z.number().min(0).max(27).default(27),
})

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const gate = await featureGuard(session, 'ajanlat')
  if (gate) return gate

  const userId = getWorkshopUserId(session)
  const url = new URL(req.url)
  const statusz = url.searchParams.get('statusz')

  const where: { userId: string; statusz?: string } = { userId }
  if (statusz) where.statusz = statusz

  const items = await prisma.ajanlat.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200,
  })

  return NextResponse.json(items)
}

export async function POST(req: NextRequest) {
  const auth = await authorize('ajanlat:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'ajanlat')
  if (gate) return gate

  const body = await req.json()
  const parsed = CreateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok', details: parsed.error.format() }, { status: 400 })
  }
  const data = parsed.data
  const userId = getWorkshopUserId(session)

  // Cross-tenant scope: az átadott felvetelId/autoId csak a saját workshop-é lehet,
  // különben két különböző workshop adata kapcsolódhatna össze ezen az API-n keresztül.
  if (data.felvetelId) {
    const ok = await prisma.felvetel.findFirst({ where: { id: data.felvetelId, userId }, select: { id: true } })
    if (!ok) return NextResponse.json({ error: 'Felvétel nem található' }, { status: 400 })
  }
  if (data.autoId) {
    const ok = await prisma.auto.findFirst({ where: { id: data.autoId, userId }, select: { id: true } })
    if (!ok) return NextResponse.json({ error: 'Autó nem található' }, { status: 400 })
  }

  const nettoOsszeg = data.tetelek.reduce((sum, t) => sum + t.nettoAr * t.mennyiseg, 0)
  const bruttoOsszeg = Math.round(nettoOsszeg * (1 + data.afaKulcs / 100))

  const stamp = await creatorStamp(session.userId, session.email)
  const ajanlat = await prisma.ajanlat.create({
    data: {
      userId,
      createdById: stamp.createdById,
      createdByName: stamp.createdByName,
      felvetelId: data.felvetelId || null,
      autoId: data.autoId || null,
      ugyfelNev: data.ugyfelNev,
      ugyfelEmail: data.ugyfelEmail || null,
      ugyfelTelefon: data.ugyfelTelefon || null,
      rendszam: data.rendszam || null,
      tetelek: JSON.stringify(data.tetelek),
      nettoOsszeg,
      bruttoOsszeg,
      afaKulcs: data.afaKulcs,
      statusz: 'DRAFT',
      ervenyesIg: data.ervenyesIg ? new Date(data.ervenyesIg) : null,
      megjegyzes: data.megjegyzes || null,
    },
  })

  await audit({
    userId: session.userId,
    workshopId: userId,
    actorEmail: session.email,
    action: 'CREATE',
    entity: 'Ajanlat',
    entityId: ajanlat.id,
    details: { ugyfelNev: data.ugyfelNev, nettoOsszeg, bruttoOsszeg },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json(ajanlat)
}
