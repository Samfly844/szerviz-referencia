import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId, canManageBilling } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'

async function getOwned(id: string, userId: string) {
  return prisma.szamla.findFirst({ where: { id, userId } })
}

// PATCH-en SZIGORÚAN szűkített whitelist — sem userId-t, sem statuszt nem írhat át a kliens.
// (Sztornózáshoz/kiállításhoz külön endpoint van.)
const SzamlaPatchSchema = z.object({
  ugyfelNev: z.string().max(200).optional(),
  ugyfelEmail: z.string().email().max(200).optional().nullable(),
  ugyfelCim: z.string().max(500).optional().nullable(),
  ugyfelAdoszam: z.string().max(50).optional().nullable(),
  fizetesiHatarido: z.coerce.date().optional().nullable(),
  megjegyzes: z.string().max(2000).optional().nullable(),
  tetelek: z.array(z.object({
    nev: z.string().max(200),
    mennyiseg: z.number().positive(),
    egysegar: z.number().nonnegative(),
    afa: z.number().min(0).max(100).optional(),
  })).max(200).optional(),
}).strict()

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  const gate = await featureGuard(session, 'szamlak')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)
  const szamla = await getOwned(id, userId)
  if (!szamla) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  return NextResponse.json(szamla)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('invoice:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'szamlak')
  if (gate) return gate
  if (!canManageBilling(session)) return NextResponse.json({ error: 'Nincs jogosultság' }, { status: 403 })

  const { id } = await params
  const userId = getWorkshopUserId(session)
  const szamla = await getOwned(id, userId)
  if (!szamla) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  if (szamla.statusz === 'SZTORNOZVA') return NextResponse.json({ error: 'Sztornózott számla nem szerkeszthető' }, { status: 400 })
  if (szamla.statusz !== 'DRAFT') return NextResponse.json({ error: 'Csak DRAFT státuszú számla szerkeszthető' }, { status: 400 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
  }
  const parsed = SzamlaPatchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })
  }
  // Extra scope a where-en (defense in depth a TOCTOU ellen).
  // A `tetelek` mező a DB-ben JSON-szövegként tárolt — serializálni kell.
  const { tetelek, ...rest } = parsed.data
  const updated = await prisma.szamla.update({
    where: { id, userId },
    data: { ...rest, ...(tetelek ? { tetelek: JSON.stringify(tetelek) } : {}) },
  })
  return NextResponse.json(updated)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('invoice:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'szamlak')
  if (gate) return gate
  if (!canManageBilling(session)) return NextResponse.json({ error: 'Nincs jogosultság' }, { status: 403 })

  const { id } = await params
  const userId = getWorkshopUserId(session)
  const szamla = await getOwned(id, userId)
  if (!szamla) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  if (szamla.statusz !== 'DRAFT') return NextResponse.json({ error: 'Csak DRAFT státuszú számla törölhető' }, { status: 400 })

  await prisma.szamla.delete({ where: { id } })
  return NextResponse.json({ message: 'Törölve' })
}
