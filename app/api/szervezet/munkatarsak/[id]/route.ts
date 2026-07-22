// PATCH /api/szervezet/munkatarsak/[id] — partner admin munkatárs deaktiválás/aktiválás
//
// Biztonság:
//  - csak OWNER + aktív partner admin hívhatja (requirePartnerAdminApi)
//  - a cél munkatárs workshopId-ja a hívó szervezeti hatókörében kell legyen
//    (getOrgScopeUserIds) ÉS a szerepe MECHANIC vagy RECEPTIONIST
//  - idegen/nem létező/rossz szerepű cél → egységes 404 (enumeration-védelem,
//    a /api/szervezet/locations DELETE konvenciója)
//  - rate limit + audit (USER_DEACTIVATE / USER_REACTIVATE) minden műveletnél
//  - deaktiváláskor a mobil apiToken-ek törlése (azonnali hozzáférés-visszavonás)

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { requirePartnerAdminApi, getOrgScopeUserIds } from '@/lib/partnerAdmin'
import { audit } from '@/lib/audit'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { logger } from '@/lib/observability/logger'

export const dynamic = 'force-dynamic'

const PatchSchema = z.object({ action: z.enum(['deactivate', 'reactivate']) })
const STAFF_ROLES = ['MECHANIC', 'RECEPTIONIST', 'VIEWER']

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requirePartnerAdminApi()
  if ('error' in guard) return guard.error
  const { user } = guard

  const { id } = await ctx.params
  if (!id || typeof id !== 'string' || id.length > 64) {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }

  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')

  const limit = rateLimit(`org:staff-toggle:${user.id}`, 60, 60 * 60_000)
  if (!limit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: user.email, ip, userAgent, details: { endpoint: '/api/szervezet/munkatarsak/[id]', scope: 'staff-toggle' } })
    return NextResponse.json({ error: 'Túl sok művelet. Próbálja újra később.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } })
  }

  let parsed
  try {
    parsed = PatchSchema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }

  const [target, scopeIds] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true, workshopId: true, deactivatedAt: true },
    }),
    getOrgScopeUserIds(user.id),
  ])

  // Tenant-izoláció: egységes 404 minden "nem a tiéd" esetre (nem szivárogtatunk infót)
  if (
    !target ||
    !target.workshopId ||
    !scopeIds.includes(target.workshopId) ||
    !STAFF_ROLES.includes(target.role)
  ) {
    return NextResponse.json({ error: 'A munkatárs nem található a szervezetedben.' }, { status: 404 })
  }

  if (parsed.data.action === 'deactivate') {
    if (target.deactivatedAt) {
      return NextResponse.json({ ok: true, alreadyDeactivated: true })
    }
    await prisma.user.update({
      where: { id },
      data: { deactivatedAt: new Date(), deactivatedBy: user.email, deactivatedReason: null },
    })
    // Mobil API-tokenek visszavonása, hogy a deaktivált fiók azonnal elveszítse a hozzáférést
    await prisma.apiToken.deleteMany({ where: { userId: id } })
    logger.info('org.staff.deactivate', { orgHeadId: user.id, targetId: id })
    await audit({
      userId: user.id,
      actorEmail: user.email,
      action: 'USER_DEACTIVATE',
      entity: 'User',
      entityId: id,
      workshopId: target.workshopId,
      details: { targetEmail: target.email, by: 'partner_admin', orgHeadId: user.id },
      ip,
      userAgent,
    })
    return NextResponse.json({ ok: true })
  }

  // reactivate
  if (!target.deactivatedAt) {
    return NextResponse.json({ ok: true, alreadyActive: true })
  }
  await prisma.user.update({
    where: { id },
    data: { deactivatedAt: null, deactivatedBy: null, deactivatedReason: null },
  })
  logger.info('org.staff.reactivate', { orgHeadId: user.id, targetId: id })
  await audit({
    userId: user.id,
    actorEmail: user.email,
    action: 'USER_REACTIVATE',
    entity: 'User',
    entityId: id,
    workshopId: target.workshopId,
    details: { targetEmail: target.email, by: 'partner_admin', orgHeadId: user.id },
    ip,
    userAgent,
  })
  return NextResponse.json({ ok: true })
}
