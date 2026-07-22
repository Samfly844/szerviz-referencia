import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'
import { signToken } from '@/lib/jwt'
import { SESSION_COOKIE, REFRESH_COOKIE } from '@/lib/session'
import { audit } from '@/lib/audit'
import { getClientIp, rateLimit } from '@/lib/rateLimit'
import { logger } from '@/lib/observability/logger'

// Impersonate session TTL: 15 perc. Rövid, mert a feature kockázatos —
// hosszabb ablak nagyobb támadási felület.
const IMPERSONATE_TTL_SEC = 15 * 60

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  if (!id || typeof id !== 'string' || id.length > 64) {
    return NextResponse.json({ error: 'Érvénytelen azonosító' }, { status: 400 })
  }

  // Per-admin rate limit: óránként max 10 impersonate
  const lim = rateLimit(`admin:impersonate:${guard.userId}`, 10, 60 * 60_000)
  if (!lim.ok) {
    void audit({
      userId: guard.userId, actorEmail: guard.email, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: id,
      details: { endpoint: '/api/admin/users/[id]/impersonate', scope: 'admin' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok impersonate kísérlet. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(lim.retryAfterSec) } },
    )
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true, workshopId: true, deactivatedAt: true },
  })
  if (!target) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })

  // Védett esetek: önmagát, másik SUPERADMIN-t, deaktivált fiókot nem lehet impersonate-elni
  if (target.id === guard.userId) {
    return NextResponse.json({ error: 'Saját fiókba nem lehet belépni impersonate-tel.' }, { status: 400 })
  }
  if (target.role === 'SUPERADMIN') {
    return NextResponse.json({ error: 'SUPERADMIN fiókba nem lehet belépni impersonate-tel.' }, { status: 403 })
  }
  if (target.deactivatedAt) {
    return NextResponse.json({ error: 'Deaktivált fiókba nem lehet belépni.' }, { status: 400 })
  }

  // Speciális JWT: a target user identitása, plusz az admin id-ja az impersonatedBy claim-ben
  const token = await signToken(
    {
      userId: target.id,
      email: target.email,
      role: target.role,
      workshopId: target.workshopId,
      impersonatedBy: guard.userId,
      impersonatedByEmail: guard.email,
    },
    IMPERSONATE_TTL_SEC,
  )

  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')

  logger.warn('admin.impersonate.start', { adminId: guard.userId, targetId: target.id })
  await audit({
    userId: guard.userId,
    actorEmail: guard.email,
    action: 'ADMIN_VIEW',
    entity: 'User',
    entityId: target.id,
    details: { kind: 'IMPERSONATE_START', targetEmail: target.email, ttlSec: IMPERSONATE_TTL_SEC },
    ip,
    userAgent,
  })

  // Beállítjuk a normál session cookie-t a target identitásával.
  // FONTOS: az admin cookie (`szerviz_admin_session`) megmarad — a vissza-gomb azt használja.
  const res = NextResponse.json({ ok: true, redirectUrl: '/dashboard' })
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: IMPERSONATE_TTL_SEC,
    path: '/',
  })
  // Impersonate alatt NINCS refresh — a meglévő refresh cookie-t töröljük, hogy a 15 perc
  // lejárta után a middleware login-ra dobjon, ne frissítsen vissza egy korábbi identitásba.
  res.cookies.delete(REFRESH_COOKIE)
  return res
}
