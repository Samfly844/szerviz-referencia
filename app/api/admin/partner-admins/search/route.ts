// GET /api/admin/partner-admins/search?email=...
// Felhasználó keresés email alapján a partner admin grant form-hoz.

import { NextRequest, NextResponse } from 'next/server'
import { requireAdminApi } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  // Per-admin rate limit — enumeration védelem, ha az admin session kompromittálódik
  const searchLimit = rateLimit(`admin:partner-search:${guard.userId}`, 60, 60 * 60_000)
  if (!searchLimit.ok) {
    void audit({
      userId: guard.userId, actorEmail: guard.email, action: 'RATE_LIMIT_BREACH', entity: 'User',
      details: { endpoint: '/api/admin/partner-admins/search', scope: 'admin' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok keresés. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(searchLimit.retryAfterSec) } },
    )
  }

  const email = req.nextUrl.searchParams.get('email')?.toLowerCase().trim()
  if (!email || !email.includes('@') || email.length > 254) {
    return NextResponse.json({ error: 'Érvénytelen email cím' }, { status: 400 })
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      deactivatedAt: true,
      partnerAdminGrantedAt: true,
    },
  })

  if (!user) {
    return NextResponse.json({ error: 'Nem található felhasználó ezzel az email-lel.' }, { status: 404 })
  }

  if (user.role === 'SUPERADMIN') {
    return NextResponse.json({ error: 'SUPERADMIN fiókhoz nem adható partner admin jogosultság.' }, { status: 400 })
  }

  return NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      partnerAdminGrantedAt: user.partnerAdminGrantedAt?.toISOString() ?? null,
    },
  })
}
