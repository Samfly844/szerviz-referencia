import { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'

async function guard() {
  const session = await getSession()
  if (!session) return { error: NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 }) }
  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) {
    return { error: NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 }) }
  }
  return { session }
}

function publicUrl(token: string) {
  const base = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  return `${base}/foglalas/${token}`
}

// Aktuális állapot: van-e token, és mi a link
export async function GET() {
  const g = await guard()
  if (g.error) return g.error
  const user = await prisma.user.findUnique({
    where: { id: getWorkshopUserId(g.session) },
    select: { bookingToken: true },
  })
  return NextResponse.json({
    enabled: !!user?.bookingToken,
    token: user?.bookingToken ?? null,
    url: user?.bookingToken ? publicUrl(user.bookingToken) : null,
  })
}

// Bekapcsolás / újragenerálás
export async function POST() {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const token = randomUUID()
  await prisma.user.update({ where: { id: getWorkshopUserId(session) }, data: { bookingToken: token } })
  return NextResponse.json({ enabled: true, token, url: publicUrl(token) })
}

// Kikapcsolás (link érvénytelenítése)
export async function DELETE() {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  await prisma.user.update({ where: { id: getWorkshopUserId(session) }, data: { bookingToken: null } })
  return NextResponse.json({ enabled: false, token: null, url: null })
}
