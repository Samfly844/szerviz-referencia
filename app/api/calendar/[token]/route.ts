import prisma from '@/lib/prisma'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { buildICalendar } from '@/lib/ical'
import { appointmentToICalEvent, type CalendarAppointment } from '@/lib/calendarFeed'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

const WINDOW_DAYS = 60

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params

  const ip = getClientIp(req)
  // 1. IP-szintű limit: az ismeretlen-token DB-lookup spam ellen (a token-kulcs nem kerülhető meg vele).
  const ipRl = rateLimit(`calfeed-ip:${ip}`, 120, 10 * 60 * 1000)
  if (!ipRl.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, details: { endpoint: '/api/calendar/[token]', scope: 'ip' } })
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(ipRl.retryAfterSec) },
    })
  }

  // 1) Token-validáció — ugyanaz a 404 minden nem-találatra (nem szivárogtat).
  const user = token
    ? await prisma.user.findUnique({
        where: { calendarFeedToken: token },
        select: { id: true, company: true, name: true },
      })
    : null
  if (!user) return new Response('Not Found', { status: 404 })

  // 2. Token-szintű limit: egy ismert feed túl-pollozása ellen (a DB-lookup után, hogy a valódi token-re vonatkozzon).
  const rl = rateLimit(`calfeed:${token}`, 60, 10 * 60 * 1000)
  if (!rl.ok) {
    void audit({
      userId: user.id, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: user.id, ip,
      details: { endpoint: '/api/calendar/[token]', scope: 'token' },
    })
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfterSec) },
    })
  }

  // 2) Plan-gate request-időben — leminősítés/lejárat azonnal leállítja a feedet.
  const sub = await getSubscription(user.id)
  if (!isFeatureEnabled(sub, 'calendar_sync')) {
    return new Response('Forbidden', { status: 403 })
  }

  // 3) Appointment-lekérés: nem lemondott + gördülő 60 napos ablak.
  const since = new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000)
  const appts = (await prisma.appointment.findMany({
    where: { userId: user.id, statusz: { not: 'lemondott' }, datum: { gte: since } },
    include: { serviceType: { select: { nev: true } }, lift: { select: { nev: true } } },
    orderBy: { datum: 'asc' },
  })) as unknown as CalendarAppointment[]

  // 4) ICS generálás.
  const calName = `${user.company || user.name || 'Szerviz'} – Időpontok`
  const ics = buildICalendar(appts.map(appointmentToICalEvent), calName)

  return new Response(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="szerviz-naptar.ics"',
      'Cache-Control': 'private, max-age=300',
    },
  })
}
