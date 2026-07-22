import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { z } from 'zod'

const KeszletSchema = z.object({
  delta: z.number().int(),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('alkatresz:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'alkatreszek')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)

  const item = await prisma.alkatresz.findFirst({ where: { id, userId } })
  if (!item) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const body = await req.json()
  const parsed = KeszletSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const newKeszlet = item.keszlet + parsed.data.delta
  if (newKeszlet < 0) return NextResponse.json({ error: 'A készlet nem mehet negatívba' }, { status: 400 })

  const updated = await prisma.alkatresz.update({
    where: { id },
    data: { keszlet: newKeszlet },
  })

  return NextResponse.json(updated)
}
