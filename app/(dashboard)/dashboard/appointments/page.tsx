import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import AppointmentsClient from './AppointmentsClient'

export default async function AppointmentsPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive) redirect('/')
  if (!canAccess(sub, 'appointments')) redirect('/')

  const now = new Date()
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth() + 1

  const monthStart = new Date(Date.UTC(year, month - 1, 1))
  const monthEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))

  const appts = await prisma.appointment.findMany({
    where: { userId: ownerId, datum: { gte: monthStart, lte: monthEnd } },
    orderBy: { datum: 'asc' },
  })

  return (
    <AppointmentsClient
      initialYear={year}
      initialMonth={month}
      initialAppts={appts.map(a => ({
        id: a.id,
        ugyfelNev: a.ugyfelNev,
        ugyfelEmail: a.ugyfelEmail,
        ugyfelTelefon: a.ugyfelTelefon,
        rendszam: a.rendszam,
        datum: a.datum.toISOString(),
        statusz: a.statusz,
        megjegyzes: a.megjegyzes,
        idotartamPerc: a.idotartamPerc,
        liftId: a.liftId,
      }))}
    />
  )
}
