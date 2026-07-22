import { NextRequest, NextResponse } from 'next/server'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import { ServiceTypeUpdateSchema } from '@/lib/schemas'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const { id } = await params
  const parsed = ServiceTypeUpdateSchema.safeParse(await req.json())
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })
  }
  const existing = await prisma.serviceType.findFirst({ where: { id, userId: getWorkshopUserId(session) } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const { szin, ...rest } = parsed.data
  const updated = await prisma.serviceType.update({
    where: { id },
    data: { ...rest, ...(szin !== undefined ? { szin: szin || null } : {}) },
  })
  return NextResponse.json(updated)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const { id } = await params
  const existing = await prisma.serviceType.findFirst({ where: { id, userId: getWorkshopUserId(session) } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  // A meglévő időpontok megmaradnak (serviceTypeId SET NULL)
  await prisma.serviceType.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
