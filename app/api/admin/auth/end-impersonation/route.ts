import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { verifyToken } from '@/lib/jwt'
import { requireAdminApi } from '@/lib/requireAdmin'
import { SESSION_COOKIE } from '@/lib/session'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'
import { logger } from '@/lib/observability/logger'

// Visszaállás az admin panelbe: töröljük a target session cookie-t.
// Az admin cookie változatlan, így a felhasználó visszatér az adminra.
export async function POST(req: NextRequest) {
  // Az admin cookie még kötelező — anélkül nem lehet impersonate-et zárni
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  // Olvassuk ki a meglévő impersonate session-t auditra
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  let targetUserId: string | null = null
  let targetEmail: string | null = null
  if (token) {
    const payload = await verifyToken(token)
    if (payload?.impersonatedBy) {
      targetUserId = payload.userId
      targetEmail = payload.email
    }
  }

  logger.warn('admin.impersonate.end', { adminId: guard.userId, targetId: targetUserId })
  await audit({
    userId: guard.userId,
    actorEmail: guard.email,
    action: 'ADMIN_VIEW',
    entity: 'User',
    entityId: targetUserId,
    details: { kind: 'IMPERSONATE_END', targetEmail },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  const res = NextResponse.json({ ok: true, redirectUrl: '/admin' })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
