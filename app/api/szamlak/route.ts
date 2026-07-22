import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId, canManageBilling } from '@/lib/workshop'
import { creatorStamp } from '@/lib/attribution'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { z } from 'zod'

const TetelSchema = z.object({
  megnevezes: z.string().min(1),
  mennyiseg: z.number().positive(),
  egyseg: z.string().default('óra'),
  nettoAr: z.number().min(0),
  afaKulcs: z.number().int().min(0).max(100).default(27),
})

const SzamlaSchema = z.object({
  felvetelId: z.string().uuid().optional(),
  ugyfelNev: z.string().min(1, 'Ügyfél neve kötelező'),
  ugyfelEmail: z.string().email().optional().or(z.literal('')),
  ugyfelCim: z.string().optional(),
  ugyfelAdoszam: z.string().optional(),
  tetelek: z.array(TetelSchema).min(1, 'Legalább egy tétel szükséges'),
  megjegyzes: z.string().optional(),
  fizetesiHatarido: z.string().optional(),
})

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  const gate = await featureGuard(session, 'szamlak')
  if (gate) return gate

  const userId = getWorkshopUserId(session)
  const szamlak = await prisma.szamla.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: { felvetel: { select: { rendszam: true } } },
  })

  return NextResponse.json(szamlak)
}

export async function POST(req: NextRequest) {
  const auth = await authorize('invoice:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'szamlak')
  if (gate) return gate
  if (!canManageBilling(session)) return NextResponse.json({ error: 'Nincs jogosultság' }, { status: 403 })

  const body = await req.json()
  const parsed = SzamlaSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Érvénytelen adatok' }, { status: 400 })
  }

  const { tetelek, fizetesiHatarido, felvetelId, ...rest } = parsed.data
  const userId = getWorkshopUserId(session)

  // Cross-tenant scope a felvetelId-re.
  if (felvetelId) {
    const ok = await prisma.felvetel.findFirst({ where: { id: felvetelId, userId }, select: { id: true } })
    if (!ok) return NextResponse.json({ error: 'Felvétel nem található' }, { status: 400 })
  }

  const nettoOsszeg = tetelek.reduce((s, t) => s + t.mennyiseg * t.nettoAr, 0)
  const bruttoOsszeg = tetelek.reduce((s, t) => s + t.mennyiseg * t.nettoAr * (1 + t.afaKulcs / 100), 0)

  const stamp = await creatorStamp(session.userId, session.email)
  const szamla = await prisma.szamla.create({
    data: {
      userId,
      createdById: stamp.createdById,
      createdByName: stamp.createdByName,
      ...rest,
      felvetelId: felvetelId || null,
      ugyfelEmail: rest.ugyfelEmail || null,
      tetelek: JSON.stringify(tetelek),
      nettoOsszeg,
      bruttoOsszeg,
      afaKulcs: tetelek[0]?.afaKulcs ?? 27,
      statusz: 'DRAFT',
      fizetesiHatarido: fizetesiHatarido ? new Date(fizetesiHatarido) : null,
    },
  })

  return NextResponse.json(szamla, { status: 201 })
}
