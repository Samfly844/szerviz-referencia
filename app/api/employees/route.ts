import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { authorize } from '@/lib/authorize'
import { canManageEmployees, getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, canExceed, getPlanLimits } from '@/lib/plan'
import { sendEmployeeInviteEmail } from '@/lib/email'
import { audit } from '@/lib/audit'
import { z } from 'zod'

const InviteSchema = z.object({
  email: z.string().email('Érvénytelen email cím'),
  role: z.enum(['MECHANIC', 'RECEPTIONIST', 'VIEWER']),
})

// A seat-limit túllépését jelző belső hiba (a Serializable tranzakcióból dobva).
class SeatLimitError extends Error {
  constructor(public limit: number) {
    super('seat_limit')
  }
}

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  if (!canManageEmployees(session)) return NextResponse.json({ error: 'Nincs jogosultság' }, { status: 403 })

  const ownerId = getWorkshopUserId(session)
  const employees = await prisma.user.findMany({
    where: { workshopId: ownerId },
    select: { id: true, email: true, name: true, role: true, createdAt: true, emailVerifiedAt: true },
    orderBy: { createdAt: 'asc' },
  })

  const pendingInvites = await prisma.employeeInvite.findMany({
    where: { ownerId, usedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, email: true, role: true, createdAt: true, expiresAt: true },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json({ employees, pendingInvites })
}

export async function POST(req: NextRequest) {
  // RBAC + seat_status + deny-audit egy helyen (2. réteg)
  const auth = await authorize('employee:manage', { entity: 'EmployeeInvite' })
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const body = await req.json()
  const parsed = InviteSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Érvénytelen adatok' }, { status: 400 })
  }

  const { email, role } = parsed.data
  const ownerId = auth.tenantId

  const sub = await getSubscription(ownerId)

  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    return NextResponse.json({ error: 'Ez az email cím már regisztrált.' }, { status: 409 })
  }

  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { name: true, company: true },
  })

  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000)

  // Seat-limit kikényszerítése + meghívó létrehozása EGY Serializable tranzakcióban (M3) —
  // két párhuzamos meghívás nem léphet túl a kereten (TOCTOU védelem).
  let invite
  try {
    invite = await prisma.$transaction(async (tx) => {
      const employeesCount = await tx.user.count({ where: { workshopId: ownerId } })
      const pendingInvites = await tx.employeeInvite.count({
        where: { ownerId, usedAt: null, expiresAt: { gt: new Date() } },
      })
      // current = (tulaj + munkatársak) + függő meghívók — a getWorkshopUsage számolásával egyezően
      const current = employeesCount + 1 + pendingInvites
      if (!canExceed(sub, 'users', current)) {
        // Ha ide jutunk, a limit biztosan nem null (null = korlátlan → canExceed true).
        const limit = sub ? getPlanLimits(sub.plan).users ?? 0 : 0
        throw new SeatLimitError(limit)
      }
      return tx.employeeInvite.upsert({
        where: { ownerId_email: { ownerId, email } },
        update: { role, token: crypto.randomUUID(), expiresAt, usedAt: null },
        create: { ownerId, email, role, expiresAt },
      })
    }, { isolationLevel: 'Serializable' })
  } catch (e) {
    if (e instanceof SeatLimitError) {
      return NextResponse.json(
        { error: `Elérted a felhasználói limitet (${e.limit}). Válts magasabb csomagra több munkatárs meghívásához.` },
        { status: 403 },
      )
    }
    throw e
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const inviteUrl = `${appUrl}/accept-invite?token=${invite.token}`

  await sendEmployeeInviteEmail(email, owner?.name ?? null, owner?.company ?? null, role, inviteUrl)

  const h = await headers()
  await audit({
    userId: auth.session.userId,
    workshopId: ownerId,
    actorEmail: auth.session.email,
    action: 'INVITE_SEND',
    entity: 'EmployeeInvite',
    entityId: invite.id,
    details: { email, role },
    ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
    userAgent: h.get('user-agent'),
  })

  return NextResponse.json({ message: 'Meghívó elküldve', inviteId: invite.id }, { status: 201 })
}
