import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import prisma from '@/lib/prisma'
import { AppointmentSchema } from '@/lib/schemas'
import { sendAppointmentConfirmationEmail } from '@/lib/email'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import { creatorStamp } from '@/lib/attribution'

function manageUrl(kezelToken: string) {
  const base = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  return base ? `${base}/idopont/${kezelToken}` : undefined
}

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const params = req.nextUrl.searchParams
  const dateFilter = params.get('date')
  const fromFilter = params.get('from')
  const toFilter = params.get('to')
  const statusFilter = params.get('statusz')

  const where: Record<string, unknown> = { userId: ownerId }
  if (dateFilter) {
    where.datum = {
      gte: new Date(`${dateFilter}T00:00:00.000Z`),
      lte: new Date(`${dateFilter}T23:59:59.999Z`),
    }
  } else if (fromFilter || toFilter) {
    where.datum = {
      ...(fromFilter ? { gte: new Date(`${fromFilter}T00:00:00.000Z`) } : {}),
      ...(toFilter ? { lte: new Date(`${toFilter}T23:59:59.999Z`) } : {}),
    }
  }
  if (statusFilter) where.statusz = statusFilter

  const appointments = await prisma.appointment.findMany({
    where,
    orderBy: { datum: 'asc' },
  })

  return NextResponse.json(appointments)
}

export async function POST(req: NextRequest) {
  const auth = await authorize('appointment:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const body = await req.json()
  const parsed = AppointmentSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok', details: parsed.error.flatten() }, { status: 400 })
  }

  const { datum, idotartamPerc, serviceTypeId, autoId, ...rest } = parsed.data

  // Ha szolgáltatás-sablon van megadva, abból vesszük az időtartamot (ha nincs explicit)
  let effIdotartam = idotartamPerc ?? 60
  if (serviceTypeId) {
    const st = await prisma.serviceType.findFirst({
      where: { id: serviceTypeId, userId: ownerId },
      select: { idotartamPerc: true },
    })
    if (!st) return NextResponse.json({ error: 'Ismeretlen szolgáltatás' }, { status: 400 })
    if (idotartamPerc == null) effIdotartam = st.idotartamPerc
  }
  if (autoId) {
    const auto = await prisma.auto.findFirst({ where: { id: autoId, userId: ownerId }, select: { id: true } })
    if (!auto) return NextResponse.json({ error: 'Ismeretlen autó' }, { status: 400 })
  }
  // Multi-tenant izoláció: a liftId csak a saját workshop liftje lehet (WR-03) —
  // idegen/nem létező UUID referenciális integritás-sértést és a napi rács
  // összeomlását (CR-03) okozná.
  if (rest.liftId) {
    const lift = await prisma.lift.findFirst({ where: { id: rest.liftId, userId: ownerId }, select: { id: true } })
    if (!lift) return NextResponse.json({ error: 'Ismeretlen emelő' }, { status: 400 })
  }

  const kezelToken = randomUUID()
  const stamp = await creatorStamp(session.userId, session.email)
  const appointment = await prisma.appointment.create({
    data: {
      ...rest,
      serviceTypeId: serviceTypeId ?? null,
      autoId: autoId ?? null,
      kezelToken,
      datum: new Date(datum),
      idotartamPerc: effIdotartam,
      userId: ownerId,
      createdById: stamp.createdById,
      createdByName: stamp.createdByName,
    },
  })

  if (rest.ugyfelEmail) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: ownerId },
        select: { name: true, company: true, phone: true },
      })
      await sendAppointmentConfirmationEmail({
        to: rest.ugyfelEmail,
        ugyfelNev: rest.ugyfelNev,
        datum: new Date(datum),
        rendszam: rest.rendszam || undefined,
        megjegyzes: rest.megjegyzes || undefined,
        szervizNev: user?.company || user?.name || 'Szerviz',
        szervizTelefon: user?.phone || undefined,
        kezelUrl: manageUrl(kezelToken),
      })
      await prisma.appointment.update({
        where: { id: appointment.id },
        data: { emailKikulve: true },
      })
    } catch (err) {
      console.error('Appointment email failed:', err)
    }
  }

  return NextResponse.json(appointment, { status: 201 })
}
