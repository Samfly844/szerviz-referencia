import { NextRequest, NextResponse } from 'next/server'
import { getAdminSession, clearAdminSession } from '@/lib/adminSession'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

export async function POST(req: NextRequest) {
  const session = await getAdminSession()
  if (session) {
    await audit({
      userId: session.userId,
      actorEmail: session.email,
      action: 'ADMIN_LOGOUT',
      entity: 'User',
      entityId: session.userId,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent'),
    })
  }
  await clearAdminSession()
  return NextResponse.redirect(new URL('/admin/login', req.url))
}
