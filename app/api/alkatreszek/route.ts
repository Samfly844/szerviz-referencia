import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { z } from 'zod'

const AlkatreszSchema = z.object({
  nev: z.string().min(1, 'Megnevezés kötelező'),
  cikkszam: z.string().optional(),
  keszlet: z.number().int().min(0).default(0),
  egysegarar: z.number().min(0).default(0),
  egyseg: z.string().default('db'),
  minimumKeszlet: z.number().int().min(0).default(0),
  megjegyzes: z.string().optional(),
})

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  const gate = await featureGuard(session, 'alkatreszek')
  if (gate) return gate

  const userId = getWorkshopUserId(session)
  const alkatreszek = await prisma.alkatresz.findMany({
    where: { userId },
    orderBy: { nev: 'asc' },
    include: { _count: { select: { felhasznalatok: true } } },
  })

  return NextResponse.json(alkatreszek)
}

export async function POST(req: NextRequest) {
  const auth = await authorize('alkatresz:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'alkatreszek')
  if (gate) return gate

  const body = await req.json()
  const parsed = AlkatreszSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Érvénytelen adatok' }, { status: 400 })
  }

  const userId = getWorkshopUserId(session)
  const alkatresz = await prisma.alkatresz.create({
    data: { userId, ...parsed.data },
  })

  return NextResponse.json(alkatresz, { status: 201 })
}
