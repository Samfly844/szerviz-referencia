import { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getSession } from '@/lib/session'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { audit } from '@/lib/audit'
import prisma from '@/lib/prisma'

// Közös guard: session → Pro (calendar_sync) → OWNER.
async function guard() {
  const session = await getSession()
  if (!session) return { error: NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 }) }
  const sub = await getSubscription(session.userId)
  if (!isFeatureEnabled(sub, 'calendar_sync')) {
    return { error: NextResponse.json({ error: 'Ez a funkció a Pro csomagtól érhető el.' }, { status: 403 }) }
  }
  if (session.role !== 'OWNER') {
    return { error: NextResponse.json({ error: 'Csak a tulajdonos kezelheti' }, { status: 403 }) }
  }
  return { session }
}

function feedUrl(token: string) {
  const base = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  return `${base}/api/calendar/${token}`
}

// Aktuális állapot.
export async function GET() {
  const g = await guard()
  if (g.error) return g.error
  const user = await prisma.user.findUnique({
    where: { id: g.session.userId },
    select: { calendarFeedToken: true },
  })
  const token = user?.calendarFeedToken ?? null
  return NextResponse.json({
    enabled: !!token,
    token,
    url: token ? feedUrl(token) : null,
  })
}

// Bekapcsolás / újragenerálás (új token → a régi URL azonnal érvénytelen).
export async function POST() {
  const g = await guard()
  if (g.error) return g.error
  const existing = await prisma.user.findUnique({
    where: { id: g.session.userId },
    select: { calendarFeedToken: true },
  })
  const token = randomUUID()
  await prisma.user.update({ where: { id: g.session.userId }, data: { calendarFeedToken: token } })
  await audit({
    userId: g.session.userId,
    actorEmail: g.session.email,
    action: 'PERMISSION_CHANGE',
    entity: 'User',
    entityId: g.session.userId,
    details: { calendarFeed: existing?.calendarFeedToken ? 'regenerated' : 'enabled' },
  })
  return NextResponse.json({ enabled: true, token, url: feedUrl(token) })
}

// Kikapcsolás (link érvénytelenítése).
export async function DELETE() {
  const g = await guard()
  if (g.error) return g.error
  await prisma.user.update({ where: { id: g.session.userId }, data: { calendarFeedToken: null } })
  await audit({
    userId: g.session.userId,
    actorEmail: g.session.email,
    action: 'PERMISSION_CHANGE',
    entity: 'User',
    entityId: g.session.userId,
    details: { calendarFeed: 'disabled' },
  })
  return NextResponse.json({ enabled: false, token: null, url: null })
}
