import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

// GDPR „right to erasure" — a self-service fióktörlés SZÁNDÉKOSAN LE VAN TILTVA.
//
// A fiók végleges törlését kizárólag a SUPERADMIN végezheti az admin felületről
// (DELETE /api/admin/users/[id]), a közös lib/gdpr.ts → eraseUser pipeline-on át.
// Ez a végpont megmarad, hogy a régi/gyorsítótárazott kliensek (és a közvetlen
// API-próbálkozások) egyértelmű 403-at kapjanak — a próbálkozást auditáljuk.
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  await audit({
    userId: session.userId,
    action: 'PERMISSION_DENY',
    entity: 'User',
    entityId: session.userId,
    details: { endpoint: '/api/gdpr/delete', reason: 'self_service_disabled' },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json(
    {
      error:
        'A fiók törlését önállóan nem lehet kezdeményezni. Kérjük, vedd fel a kapcsolatot az ügyfélszolgálattal — a törlést az adminisztrátor végzi el.',
    },
    { status: 403 },
  )
}
