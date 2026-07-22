// POST /api/szervezet/locations/respond — a MEGHÍVOTT telephely-fiók válasza
// body: { inviteId: string, accept: boolean }
//
// Biztonság:
//  - csak bejelentkezett OWNER hívhatja
//  - a meghívó email-jének EGYEZNIE kell a hívó email-jével (más nevében nem fogadhat el)
//  - elfogadáskor: parentOrgId = orgHeadId (a hozzáférés CSAK itt jön létre)
//  - audit minden válaszra

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

const Schema = z.object({
  inviteId: z.string().min(1).max(64),
  accept: z.boolean(),
})

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const me = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, role: true, parentOrgId: true, deactivatedAt: true },
  })
  if (!me || me.deactivatedAt || me.role !== 'OWNER') {
    return NextResponse.json({ error: 'Nincs jogosultság' }, { status: 403 })
  }

  let parsed
  try {
    parsed = Schema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }

  const invite = await prisma.orgLinkInvite.findUnique({
    where: { id: parsed.data.inviteId },
    select: { id: true, orgHeadId: true, email: true, status: true },
  })

  // A meghívónak léteznie kell, pending státuszban, ÉS a hívó email-jére kell szólnia
  if (!invite || invite.status !== 'pending' || invite.email.toLowerCase() !== me.email.toLowerCase()) {
    return NextResponse.json({ error: 'A meghívó nem található vagy már lezárult.' }, { status: 404 })
  }

  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')

  if (!parsed.data.accept) {
    await prisma.orgLinkInvite.update({
      where: { id: invite.id },
      data: { status: 'declined', respondedAt: new Date() },
    })
    await audit({
      userId: me.id,
      actorEmail: me.email,
      action: 'PERMISSION_CHANGE',
      entity: 'User',
      entityId: me.id,
      details: { orgLink: 'invite_declined', orgHeadId: invite.orgHeadId },
      ip,
      userAgent,
    })
    return NextResponse.json({ ok: true, accepted: false })
  }

  // Elfogadás — de csak ha még nem tartozik máshová (verseny-védelem)
  if (me.parentOrgId) {
    return NextResponse.json({ error: 'A fiókod már egy szervezethez tartozik.' }, { status: 409 })
  }

  // A szervezet-fej még létezik és partner admin?
  const orgHead = await prisma.user.findUnique({
    where: { id: invite.orgHeadId },
    select: { id: true, partnerAdminGrantedAt: true, deactivatedAt: true },
  })
  if (!orgHead || orgHead.deactivatedAt || !orgHead.partnerAdminGrantedAt) {
    return NextResponse.json({ error: 'A meghívó szervezet már nem aktív.' }, { status: 410 })
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: me.id }, data: { parentOrgId: invite.orgHeadId } }),
    prisma.orgLinkInvite.update({ where: { id: invite.id }, data: { status: 'accepted', respondedAt: new Date() } }),
  ])

  await audit({
    userId: me.id,
    actorEmail: me.email,
    action: 'PERMISSION_CHANGE',
    entity: 'User',
    entityId: me.id,
    details: { orgLink: 'invite_accepted', orgHeadId: invite.orgHeadId },
    ip,
    userAgent,
  })

  return NextResponse.json({ ok: true, accepted: true })
}
