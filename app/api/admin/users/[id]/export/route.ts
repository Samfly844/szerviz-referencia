import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'
import { buildGdprExport } from '@/lib/gdpr'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'
import { logger } from '@/lib/observability/logger'

export const dynamic = 'force-dynamic'

// SUPERADMIN: egy adott felhasználó GDPR-adatexportja (gépileg olvasható JSON).
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  if (!id || typeof id !== 'string' || id.length > 64) {
    return NextResponse.json({ error: 'Érvénytelen azonosító' }, { status: 400 })
  }

  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true } })
  if (!target) {
    return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })
  }

  const exportData = await buildGdprExport(id)
  const json = JSON.stringify(exportData, null, 2)
  const dateStr = new Date().toISOString().split('T')[0]

  logger.info('admin.user.gdpr_export', { adminId: guard.userId, targetId: id })
  await audit({
    userId: guard.userId,
    actorEmail: guard.email,
    action: 'EXPORT',
    entity: 'User',
    entityId: id,
    details: { targetEmail: target.email },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return new NextResponse(json, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="gdpr-export-${id}-${dateStr}.json"`,
    },
  })
}
