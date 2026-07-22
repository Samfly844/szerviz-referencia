import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import prisma from '@/lib/prisma'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import { audit } from '@/lib/audit'

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('employee:manage', { entity: 'EmployeeInvite' })
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session

  const { id } = await params
  const ownerId = getWorkshopUserId(session)

  const invite = await prisma.employeeInvite.findFirst({ where: { id, ownerId } })
  if (!invite) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  await prisma.employeeInvite.delete({ where: { id } })

  const h = await headers()
  await audit({
    userId: session.userId,
    workshopId: session.workshopId ?? session.userId,
    actorEmail: session.email,
    action: 'DELETE',
    entity: 'EmployeeInvite',
    entityId: id,
    details: { email: invite.email, role: invite.role },
    ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
    userAgent: h.get('user-agent'),
  })

  return NextResponse.json({ message: 'Meghívó visszavonva' })
}
