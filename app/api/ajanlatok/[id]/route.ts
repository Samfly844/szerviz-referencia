import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const UpdateSchema = z.object({
  ugyfelNev: z.string().min(1).max(200).optional(),
  ugyfelEmail: z.string().email().max(200).optional().nullable(),
  ugyfelTelefon: z.string().max(50).optional().nullable(),
  rendszam: z.string().max(20).optional().nullable(),
  tetelek: z.array(z.object({
    megnevezes: z.string().min(1).max(200),
    mennyiseg: z.number().min(0).max(99999),
    egyseg: z.string().max(20),
    nettoAr: z.number().min(0).max(99999999),
    afaKulcs: z.number().min(0).max(27),
  })).optional(),
  ervenyesIg: z.string().optional().nullable(),
  megjegyzes: z.string().max(2000).optional().nullable(),
  afaKulcs: z.number().min(0).max(27).optional(),
  statusz: z.enum(['DRAFT', 'KIKULVE', 'ELFOGADVA', 'ELUTASITVA', 'LEJART']).optional(),
})

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const gate = await featureGuard(session, 'ajanlat')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)

  const ajanlat = await prisma.ajanlat.findFirst({ where: { id, userId } })
  if (!ajanlat) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  return NextResponse.json(ajanlat)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('ajanlat:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'ajanlat')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)

  const existing = await prisma.ajanlat.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()

  // Kiküldött/lezárt ajánlat tartalma nem módosítható — csak státusz-változás engedélyezett
  const contentFields = ['ugyfelNev', 'ugyfelEmail', 'ugyfelTelefon', 'rendszam', 'tetelek', 'ervenyesIg', 'megjegyzes', 'afaKulcs']
  const hasContentChange = contentFields.some(f => f in body)
  if (hasContentChange && existing.statusz !== 'DRAFT') {
    return NextResponse.json({ error: 'Kiküldött ajánlat tartalma nem módosítható' }, { status: 403 })
  }

  const parsed = UpdateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })
  }
  const data = parsed.data

  const updateData: Record<string, unknown> = {}
  if (data.ugyfelNev !== undefined) updateData.ugyfelNev = data.ugyfelNev
  if (data.ugyfelEmail !== undefined) updateData.ugyfelEmail = data.ugyfelEmail
  if (data.ugyfelTelefon !== undefined) updateData.ugyfelTelefon = data.ugyfelTelefon
  if (data.rendszam !== undefined) updateData.rendszam = data.rendszam
  if (data.megjegyzes !== undefined) updateData.megjegyzes = data.megjegyzes
  if (data.ervenyesIg !== undefined) updateData.ervenyesIg = data.ervenyesIg ? new Date(data.ervenyesIg) : null
  if (data.statusz !== undefined) updateData.statusz = data.statusz

  if (data.tetelek) {
    const netto = data.tetelek.reduce((s, t) => s + t.nettoAr * t.mennyiseg, 0)
    const afa = data.afaKulcs ?? existing.afaKulcs
    updateData.tetelek = JSON.stringify(data.tetelek)
    updateData.nettoOsszeg = netto
    updateData.bruttoOsszeg = Math.round(netto * (1 + afa / 100))
    if (data.afaKulcs !== undefined) updateData.afaKulcs = data.afaKulcs
  }

  const updated = await prisma.ajanlat.update({ where: { id }, data: updateData })

  if (data.statusz && data.statusz !== existing.statusz && existing.felvetelId) {
    const felvetelStatusz =
      data.statusz === 'ELFOGADVA' ? 'elfogadva' :
      data.statusz === 'ELUTASITVA' ? 'elutasitva' : null
    if (felvetelStatusz) {
      await prisma.felvetel.updateMany({
        where: { id: existing.felvetelId, userId },
        data: { statusz: felvetelStatusz },
      }).catch(() => {})
    }
  }

  await audit({
    userId: session.userId,
    workshopId: userId,
    actorEmail: session.email,
    action: data.statusz && data.statusz !== existing.statusz ? 'STATUS_CHANGE' : 'UPDATE',
    entity: 'Ajanlat',
    entityId: id,
    details: data.statusz ? { from: existing.statusz, to: data.statusz } : { changedFields: Object.keys(updateData) },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json(updated)
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('ajanlat:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'ajanlat')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)

  const existing = await prisma.ajanlat.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.ajanlat.delete({ where: { id } })

  await audit({
    userId: session.userId,
    workshopId: userId,
    actorEmail: session.email,
    action: 'DELETE',
    entity: 'Ajanlat',
    entityId: id,
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json({ ok: true })
}
