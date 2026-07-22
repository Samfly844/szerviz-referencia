// POST   /api/szervezet/locations         — partner admin telephely-meghívó létrehozása (email alapján)
// DELETE /api/szervezet/locations          — partner admin telephely leválasztása (body: { locationId })
//
// Biztonság:
//  - csak OWNER + aktív partner admin hívhatja (server-side gating)
//  - elfogadás-alapú: a meghívó NEM ad azonnal hozzáférést, a célfiók tulajdonosának
//    el kell fogadnia (tenant izoláció — idegen fiók adatához nem fér hozzá konszenzus nélkül)
//  - leválasztásnál csak a SAJÁT szervezethez tartozó telephely választható le
//  - rate limit + audit (PERMISSION_CHANGE) minden műveletnél
//  - a meghívás-célpont deaktivált fiók nem lehet (WS1.5 security-sentinel zárás,
//    2026-07-13 — defense-in-depth: a /respond végpont a hívó saját deactivatedAt-jét
//    amúgy is frissen, cache nélkül ellenőrzi, tehát ez a réteg korábban sem volt
//    kizsákmányolható, de a POST oldalon is konzisztensen tiltania kell)

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { requirePartnerAdminApi } from '@/lib/partnerAdmin'
import { audit } from '@/lib/audit'
import { rateLimit, getClientIp } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

const CreateSchema = z.object({ email: z.string().email().max(254) })

export async function POST(req: NextRequest) {
  const guard = await requirePartnerAdminApi()
  if ('error' in guard) return guard.error
  const { user } = guard
  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')

  const limit = rateLimit(`org:invite:${user.id}`, 30, 60 * 60_000)
  if (!limit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: user.email, ip, userAgent, details: { endpoint: '/api/szervezet/locations', scope: 'org-invite' } })
    return NextResponse.json({ error: 'Túl sok meghívó. Próbálja újra később.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } })
  }

  let parsed
  try {
    parsed = CreateSchema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen email cím' }, { status: 400 })
  }
  const email = parsed.data.email.toLowerCase().trim()

  if (email === user.email.toLowerCase()) {
    return NextResponse.json({ error: 'A saját fiók nem adható hozzá telephelyként.' }, { status: 400 })
  }

  const target = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true, parentOrgId: true, deactivatedAt: true },
  })

  // Enumeration-óvatos, de informatív hibák (partner admin megbízható szerep)
  if (!target) {
    return NextResponse.json({ error: 'Nincs ilyen email-lel regisztrált fiók.' }, { status: 404 })
  }
  if (target.deactivatedAt) {
    return NextResponse.json({ error: 'Ez a fiók jelenleg nem aktív, nem hívható meg telephelyként.' }, { status: 400 })
  }
  if (target.role !== 'OWNER') {
    return NextResponse.json({ error: 'Csak önálló (tulajdonosi) fiók adható hozzá telephelyként.' }, { status: 400 })
  }
  if (target.parentOrgId) {
    return NextResponse.json({
      error: target.parentOrgId === user.id
        ? 'Ez a fiók már a szervezeted telephelye.'
        : 'Ez a fiók már egy másik szervezethez tartozik.',
    }, { status: 409 })
  }

  // Meghívó létrehozása vagy újraküldése (pending-re állítás)
  await prisma.orgLinkInvite.upsert({
    where: { orgHeadId_email: { orgHeadId: user.id, email } },
    create: { orgHeadId: user.id, email, status: 'pending' },
    update: { status: 'pending', respondedAt: null, createdAt: new Date() },
  })

  await audit({
    userId: user.id,
    actorEmail: user.email,
    action: 'PERMISSION_CHANGE',
    entity: 'User',
    entityId: target.id,
    details: { orgLink: 'invite_sent', targetEmail: email, orgHeadId: user.id },
    ip,
    userAgent,
  })

  return NextResponse.json({ ok: true })
}

const DeleteSchema = z.object({ locationId: z.string().min(1).max(64) })

export async function DELETE(req: NextRequest) {
  const guard = await requirePartnerAdminApi()
  if ('error' in guard) return guard.error
  const { user } = guard
  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')

  let parsed
  try {
    parsed = DeleteSchema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen azonosító' }, { status: 400 })
  }

  const location = await prisma.user.findUnique({
    where: { id: parsed.data.locationId },
    select: { id: true, email: true, parentOrgId: true },
  })

  // Csak a SAJÁT szervezethez tartozó telephely választható le
  if (!location || location.parentOrgId !== user.id) {
    return NextResponse.json({ error: 'A telephely nem található a szervezetedben.' }, { status: 404 })
  }

  await prisma.user.update({ where: { id: location.id }, data: { parentOrgId: null } })
  // A meghívót is töröljük, hogy újra meghívható legyen később
  await prisma.orgLinkInvite.deleteMany({ where: { orgHeadId: user.id, email: location.email.toLowerCase() } })

  await audit({
    userId: user.id,
    actorEmail: user.email,
    action: 'PERMISSION_CHANGE',
    entity: 'User',
    entityId: location.id,
    details: { orgLink: 'unlinked', targetEmail: location.email, orgHeadId: user.id },
    ip,
    userAgent,
  })

  return NextResponse.json({ ok: true })
}
