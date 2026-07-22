import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import prisma from '@/lib/prisma'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import { audit, diffFields } from '@/lib/audit'
import { z } from 'zod'

async function auditContext() {
  const h = await headers()
  return {
    ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
    userAgent: h.get('user-agent'),
  }
}

const UpdateSchema = z.object({
  role: z.enum(['MECHANIC', 'RECEPTIONIST', 'VIEWER']),
})

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('employee:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session

  const { id } = await params
  const ownerId = getWorkshopUserId(session)

  const employee = await prisma.user.findFirst({ where: { id, workshopId: ownerId } })
  if (!employee) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const body = await req.json()
  const parsed = UpdateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const updated = await prisma.user.update({
    where: { id },
    data: { role: parsed.data.role },
    select: { id: true, email: true, name: true, role: true },
  })

  const { ip, userAgent } = await auditContext()
  await audit({
    userId: session.userId,
    workshopId: session.workshopId ?? session.userId,
    actorEmail: session.email,
    action: 'PERMISSION_CHANGE',
    entity: 'User',
    entityId: id,
    details: { targetEmail: employee.email, ...diffFields({ role: employee.role }, { role: updated.role }) },
    ip,
    userAgent,
  })

  return NextResponse.json(updated)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('employee:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session

  const { id } = await params
  const ownerId = getWorkshopUserId(session)

  const employee = await prisma.user.findFirst({ where: { id, workshopId: ownerId } })
  if (!employee) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  await prisma.user.delete({ where: { id } })

  const { ip, userAgent } = await auditContext()
  await audit({
    userId: session.userId,
    workshopId: session.workshopId ?? session.userId,
    actorEmail: session.email,
    action: 'DELETE',
    entity: 'User',
    entityId: id,
    details: { targetEmail: employee.email, targetRole: employee.role },
    ip,
    userAgent,
  })

  return NextResponse.json({ message: 'Munkatárs törölve' })
}
