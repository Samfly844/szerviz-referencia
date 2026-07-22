import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { z } from 'zod'

const UpdateSchema = z.object({
  nev: z.string().min(1).optional(),
  cikkszam: z.string().optional(),
  keszlet: z.number().int().min(0).optional(),
  egysegarar: z.number().min(0).optional(),
  egyseg: z.string().optional(),
  minimumKeszlet: z.number().int().min(0).optional(),
  megjegyzes: z.string().optional(),
})

const KeszletSchema = z.object({
  delta: z.number().int(),
  megjegyzes: z.string().optional(),
})

async function getOwned(id: string, userId: string) {
  return prisma.alkatresz.findFirst({ where: { id, userId } })
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  const gate = await featureGuard(session, 'alkatreszek')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)
  const item = await prisma.alkatresz.findFirst({
    where: { id, userId },
    include: {
      felhasznalatok: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { felvetel: { select: { id: true, rendszam: true, createdAt: true } } },
      },
    },
  })
  if (!item) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  return NextResponse.json(item)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('alkatresz:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'alkatreszek')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)
  const item = await getOwned(id, userId)
  if (!item) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const body = await req.json()
  const parsed = UpdateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const updated = await prisma.alkatresz.update({ where: { id }, data: parsed.data })
  return NextResponse.json(updated)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('alkatresz:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'alkatreszek')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)
  const item = await getOwned(id, userId)
  if (!item) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  await prisma.alkatresz.delete({ where: { id } })
  return NextResponse.json({ message: 'Törölve' })
}
