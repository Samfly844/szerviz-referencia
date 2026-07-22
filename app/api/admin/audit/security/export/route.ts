// GET /api/admin/audit/security/export
// CSV letöltés jogi célokra: biztonsági audit bejegyzések teljes adattal.
//
// Query params:
//   from   YYYY-MM-DD  (kötelező)
//   to     YYYY-MM-DD  (kötelező)
//   action opcionális szűrő

import { NextRequest, NextResponse } from 'next/server'
import { requireAdminApi } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const SECURITY_ACTIONS = [
  'JWT_VIOLATION',
  'TENANT_ISOLATION_VIOLATION',
  'RATE_LIMIT_BREACH',
  'SECURITY_ALERT',
  'LOGIN_FAIL',
  'ADMIN_LOGIN_FAIL',
  'ADMIN_OTP_FAIL',
  'PERMISSION_DENY',
  'PERMISSION_CHANGE',
  'USER_DEACTIVATE',
  'USER_REACTIVATE',
  'PASSWORD_CHANGE',
  'PASSWORD_RESET',
]

function csvEscape(value: string | null | undefined): string {
  if (value == null) return ''
  const s = String(value)
  // Ha idézőjelet, vesszőt vagy sortörést tartalmaz, idézőjelbe kell zárni
  if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

function csvRow(fields: Array<string | null | undefined>): string {
  return fields.map(csvEscape).join(',')
}

export async function GET(req: NextRequest) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { searchParams } = new URL(req.url)
  const fromParam = searchParams.get('from')
  const toParam   = searchParams.get('to')
  const action    = searchParams.get('action')

  if (!fromParam || !toParam) {
    return NextResponse.json({ error: 'from és to paraméter kötelező (YYYY-MM-DD)' }, { status: 400 })
  }

  const fromDate = new Date(fromParam + 'T00:00:00.000Z')
  const toDate   = new Date(toParam   + 'T23:59:59.999Z')

  if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
    return NextResponse.json({ error: 'Érvénytelen dátumformátum' }, { status: 400 })
  }

  if (toDate < fromDate) {
    return NextResponse.json({ error: 'A végdátum nem lehet korábbi a kezdődátumnál' }, { status: 400 })
  }

  const actionFilter = action && SECURITY_ACTIONS.includes(action) ? action : undefined

  // Max 50 000 sor exporthoz (kb. 5-10 MB CSV)
  const logs = await prisma.auditLog.findMany({
    where: {
      action: actionFilter ? actionFilter : { in: SECURITY_ACTIONS },
      createdAt: { gte: fromDate, lte: toDate },
    },
    orderBy: { createdAt: 'desc' },
    take: 50_000,
    select: {
      id: true,
      createdAt: true,
      action: true,
      entity: true,
      entityId: true,
      userId: true,
      workshopId: true,
      actorEmail: true,
      ip: true,
      userAgent: true,
      details: true,
    },
  })

  const filename = `security-audit-${fromParam}-${toParam}.csv`

  const header = csvRow([
    'id',
    'createdAt_utc',
    'action',
    'entity',
    'entityId',
    'userId',
    'workshopId',
    'actorEmail',
    'ip',
    'userAgent',
    'details',
  ])

  const rows = logs.map(log =>
    csvRow([
      log.id,
      log.createdAt.toISOString(),
      log.action,
      log.entity,
      log.entityId,
      log.userId,
      log.workshopId,
      log.actorEmail,
      log.ip,
      log.userAgent,
      log.details,
    ])
  )

  const csv = [header, ...rows].join('\r\n') + '\r\n'

  // UTF-8 BOM (U+FEFF) hogy Excel helyesen nyissa meg
  const body = '﻿' + csv

  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Export-Count': String(logs.length),
      'X-Export-From': fromParam,
      'X-Export-To': toParam,
    },
  })
}
