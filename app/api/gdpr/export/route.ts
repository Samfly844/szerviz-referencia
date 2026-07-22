import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

// GDPR adatexport JSON-ben — a self-service JSON-export SZÁNDÉKOSAN LE VAN TILTVA.
//
// A teljes, gépileg olvasható JSON-exportot kizárólag a SUPERADMIN kérheti le
// (GET /api/admin/users/[id]/export). A felhasználónak a CSV-export elérhető marad
// a Beállítások → GDPR szekcióban (/api/usage/export).
// Ez a végpont megmarad, hogy a közvetlen API-próbálkozások egyértelmű 403-at
// kapjanak — a próbálkozást auditáljuk.
export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  await audit({
    userId: session.userId,
    action: 'PERMISSION_DENY',
    entity: 'User',
    entityId: session.userId,
    details: { endpoint: '/api/gdpr/export', reason: 'self_service_disabled' },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json(
    {
      error:
        'A JSON-formátumú adatexport csak az adminisztrátoron keresztül érhető el. A CSV-export a Beállítások → GDPR szekcióban elérhető.',
    },
    { status: 403 },
  )
}
